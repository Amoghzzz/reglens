'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import s from './reglens.module.css';
import type { ChunkView, PanelState } from './types';
import { cx, formatDate } from './format';
import { Spinner, downloadCsv, openSource, useDirections } from './tools';
import Link from 'next/link';
import { ENTITIES } from '../../lib/entities';
import { sentenceCase } from '../../lib/titles';
import { SealIcon } from './icons';
import { printPolicyReport } from './exportPolicy';
import { POLICY_EXAMPLES as EXAMPLES } from '../../lib/policyExamples';

/* Shapes returned by /api/policy-check (see src/lib/policycheck.ts). */
export interface FindingView {
  status: 'gap' | 'unclear';
  requirement: string;
  issue: string;
  fix: string;
  chunkId: string;
  para: string;
  quote: string;
  verified: boolean;
  quoteVerified: boolean;
  title: string;
}

export interface StepView {
  id: number;
  title: string;
  summary: string;
  findings: FindingView[];
  meets: { requirement: string; chunkId: string; para: string; verified: boolean; title: string }[];
}

export interface PolicyResponse {
  product: string;
  entity: string;
  entityName: string;
  entitySource: 'chosen' | 'detected' | 'unknown';
  steps: StepView[];
  notChecked: string[];
  counts: { gaps: number; unclear: number; stepsWithoutFindings: number };
  directions: { document: string; title: string; date: string }[];
  dropped: number;
  truncated: boolean;
  /** Lines in the description that read like instructions to the AI (ignored by the check). */
  injection?: string[];
  model: string;
  timeMs: number;
  chunks: Record<string, ChunkView>;
}

const STATUS_LABEL = { gap: 'Gap', unclear: 'Open question' } as const;

const HOW = [
  { title: 'Describe or upload your journey', text: 'Type the steps, or upload a PDF or a picture of the flowchart.' },
  { title: 'RegLens finds the rules for each step', text: 'It searches the RBI Master Directions for your kind of entity.' },
  { title: 'You get gaps and open questions', text: 'Each one says what to change and cites the exact paragraph.' },
];


const COMMON = ['NBFC', 'CB', 'SFB', 'UCB', 'HFC'];

interface SampleInfo {
  id: string;
  label: string;
  runAt: string;
}

interface Proof {
  run: number;
  planted: number;
  caughtPct: number | null;
  falseAlarms: number;
  cleanFlows: number;
}

/**
 * The policy check: describe or upload a product journey, process or policy, and RegLens checks each step against the
 * RBI Directions for the entity that runs it, showing gaps and open questions with the paragraph each comes from.
 */
export default function PolicyCheckView({
  onOpen,
  onAsk,
  onSwitchToAsk,
}: {
  onOpen: (p: PanelState) => void;
  onAsk: (q: string) => void;
  onSwitchToAsk: () => void;
}) {
  const { directions } = useDirections();
  const [entity, setEntity] = useState('');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [quotaHit, setQuotaHit] = useState(false);
  const [result, setResult] = useState<PolicyResponse | null>(null);
  const [sample, setSample] = useState<SampleInfo | null>(null);
  const [samples, setSamples] = useState<SampleInfo[]>([]);
  const [proof, setProof] = useState<Proof | null>(null);
  const [formOpen, setFormOpen] = useState(true);
  const [show, setShow] = useState<'issues' | 'all'>('issues');
  const fileRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLElement>(null);

  // Saved sample reports and the latest test results, for the "see a sample" buttons and the proof line.
  useEffect(() => {
    fetch('/api/policy-sample')
      .then((r) => r.json())
      .then((j) => setSamples(Array.isArray(j.available) ? j.available : []))
      .catch(() => {});
    fetch('/api/quality')
      .then((r) => r.json())
      .then((j) => {
        const p = j?.policy?.summary;
        if (p?.run && p.planted) setProof(p);
      })
      .catch(() => {});
  }, []);

  // Bring the result into view when it arrives.
  useEffect(() => {
    if (result) resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [result]);

  const indexed = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of directions) m.set(d.entity, (m.get(d.entity) ?? 0) + 1);
    return m;
  }, [directions]);
  // Until the list of indexed Directions has loaded, show every kind of entity.
  const available = ENTITIES.filter((e) => !directions.length || indexed.get(e.code));
  const common = available.filter((e) => COMMON.includes(e.code));
  const others = available.filter((e) => !COMMON.includes(e.code));

  // Honest progress: a timer, and which of the server's three stages is probably under way.
  useEffect(() => {
    if (!running) return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  const stage = elapsed < 6 ? 0 : elapsed < 14 ? 1 : 2;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setFileName(file.name);
    if (/\.(txt|md)$/i.test(file.name) || file.type.startsWith('text/')) {
      setText(await file.text());
      return;
    }
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(file.name)) {
      setError('Upload a PDF, an image of the flow (PNG, JPG or WebP) or a text file. For Word files, save as PDF first.');
      return;
    }
    setReading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/extract-text', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not read that file.');
      setText(data.text);
      if (data.fromImage) setFileName(`${file.name} (steps read from the image; check them before running)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.');
    } finally {
      setReading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const showResult = (data: PolicyResponse, from: SampleInfo | null) => {
    setResult(data);
    setSample(from);
    setShow('issues');
    setFormOpen(false);
  };

  const run = async () => {
    setRunning(true);
    setError('');
    setQuotaHit(false);
    setResult(null);
    try {
      const res = await fetch('/api/policy-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, entity }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.quota) setQuotaHit(true);
        throw new Error(data?.error || 'Could not run the check.');
      }
      showResult(data, null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run the check.');
    } finally {
      setRunning(false);
    }
  };

  const openSample = async (info: SampleInfo) => {
    setError('');
    setQuotaHit(false);
    try {
      const res = await fetch(`/api/policy-sample?id=${encodeURIComponent(info.id)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load the sample report.');
      const ex = EXAMPLES.find((e) => e.id === info.id);
      if (ex) {
        setText(ex.text);
        setEntity(ex.entity);
        setFileName('');
      }
      showResult(data.response, info);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the sample report.');
    }
  };

  const startOver = () => {
    setResult(null);
    setSample(null);
    setText('');
    setEntity('');
    setFileName('');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const steps = result?.steps ?? [];
  const shownSteps = show === 'all' ? steps : steps.filter((st) => st.findings.length);
  const topFixes = steps.flatMap((st) => st.findings.filter((f) => f.status === 'gap').map((f) => ({ st, f }))).slice(0, 3);
  const stagesText = ['Splitting the journey into steps', 'Finding the RBI rules for each step', 'Checking each step against the rules'];
  const firstSample = samples[0];

  const jumpTo = (id: number) => {
    setShow('issues');
    requestAnimationFrame(() => document.getElementById(`pc-step-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <>
      <div className={cx(s.pcBand, result && s.pcBandCompact)}>
        <div className={s.pcBandInner}>
          <header className={s.pcHero}>
            <p className={s.pcEyebrow}>Policy check · for product and compliance teams</p>
            <h1 className={s.pcTitle}>Check a product journey against RBI rules</h1>
            <p className={s.pcLede}>
              For banks, NBFCs and co-operative banks in India. Paste a loan, card or collections journey and RegLens
              finds the RBI Master Directions that govern each step, flags the gaps and tells you what to change, citing
              the exact paragraph.
            </p>
            <div className={s.pcHeroActions}>
              {firstSample && (
                <button type="button" className={s.pcGhostButton} onClick={() => void openSample(firstSample)}>
                  See an example report
                </button>
              )}
              <button type="button" className={s.pcTextLink} onClick={onSwitchToAsk}>
                Have one question instead? Ask the rules →
              </button>
            </div>
          </header>

          <ol className={s.pcHow} aria-label="How it works">
            {HOW.map((h, i) => (
              <li key={h.title} className={s.pcHowItem}>
                <span className={s.pcHowNum}>{i + 1}</span>
                <div>
                  <p className={s.pcHowTitle}>{h.title}</p>
                  <p className={s.pcHowText}>{h.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <main className={cx(s.toolWide, s.pcMain)}>
        {!formOpen && result ? (
          <div className={cx(s.pcCard, s.pcCollapsed)}>
            <div>
              <p className={s.pcCollapsedLabel}>{sample ? 'Example journey' : 'Your journey'}</p>
              <p className={s.pcCollapsedText}>
                {sentenceCase(result.product || 'Untitled journey')}
                {result.entityName ? ` · ${result.entityName}` : ''}
              </p>
            </div>
            <div className={s.pcCollapsedActions}>
              <button type="button" className={s.actionButton} onClick={() => setFormOpen(true)}>
                Edit journey
              </button>
              <button type="button" className={s.actionButton} onClick={startOver}>
                New check
              </button>
            </div>
          </div>
        ) : (
          <div className={cx(s.pcGrid, (result || running) && s.pcGridSingle)}>
            <section className={s.pcCard} aria-labelledby="pc-form-title">
              <h2 id="pc-form-title" className={s.pcCardTitle}>
                Your journey
              </h2>

              <label className={s.field}>
                <span className={s.fieldLabel}>Who runs this product?</span>
                <span className={s.pcHelp}>The rules differ for banks, NBFCs and co-operative banks. Not sure? Leave it and RegLens works it out.</span>
                <select className={s.select} value={entity} onChange={(e) => setEntity(e.target.value)}>
                  <option value="">Work it out from the description</option>
                  <optgroup label="Most common">
                    {common.map((e) => (
                      <option key={e.code} value={e.code}>
                        {e.name}
                      </option>
                    ))}
                  </optgroup>
                  {others.length > 0 && (
                    <optgroup label="Other regulated entities">
                      {others.map((e) => (
                        <option key={e.code} value={e.code}>
                          {e.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>

              <div className={s.field}>
                <label htmlFor="pc-text" className={s.fieldLabel}>
                  Journey steps
                </label>
                <span className={s.pcHelp}>
                  One step per line. Say what the customer sees and agrees to, what you do, and where money and data go.
                </span>
                <textarea
                  id="pc-text"
                  className={s.policyInput}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={'1. Customer opens the app and completes video KYC\n2. The app shows the Key Fact Statement with the APR and all fees\n3. The loan is credited to the customer\'s own bank account\n...'}
                  rows={10}
                />
                <div className={s.pcExamples}>
                  <span className={s.uploadNote}>Or start from an example:</span>
                  {EXAMPLES.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      className={s.filterChip}
                      onClick={() => {
                        setText(ex.text);
                        setEntity(ex.entity);
                        setFileName('');
                      }}
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={s.pcActions}>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,image/png,image/jpeg,image/webp"
                  className={s.srOnly}
                  onChange={(e) => void onFile(e.target.files?.[0])}
                  id="policy-file"
                />
                <button type="button" className={s.actionButton} onClick={() => fileRef.current?.click()} disabled={reading}>
                  {reading ? <Spinner /> : null}
                  {reading ? 'Reading file' : 'Upload PDF or flowchart'}
                </button>
                <button
                  type="button"
                  className={s.primaryButton}
                  onClick={() => void run()}
                  disabled={text.trim().length < 80 || running || reading}
                >
                  {running ? <Spinner /> : null}
                  {running ? 'Checking' : 'Check against RBI rules'}
                </button>
              </div>
              <p className={s.uploadNote}>
                {fileName ? `${fileName}. ` : 'PDF, PNG, JPG or text up to 15 MB, or type the steps. '}
                {text.trim().length > 0 && text.trim().length < 80
                  ? 'Add a little more detail: a few steps at least.'
                  : text
                    ? `${text.length.toLocaleString('en-IN')} characters.`
                    : ''}
              </p>
              {proof && (
                <p className={s.pcProof}>
                  <SealIcon className={s.pcProofIcon} />
                  <span>
                    In testing on {proof.run} sample journeys, RegLens caught {proof.caughtPct}% of {proof.planted} planted
                    rule breaks, with {proof.falseAlarms} false alarm{proof.falseAlarms === 1 ? '' : 's'} on{' '}
                    {proof.cleanFlows} rule-following journeys. <Link href="/quality">See how it&apos;s tested</Link>
                  </span>
                </p>
              )}
              <p className={s.pcPrivacy}>
                Your journey is sent to Google&apos;s Gemini AI to run the check and is not saved. RegLens keeps a short{' '}
                <Link href="/audit">audit log</Link> of each check: the product name it gives the journey, the number of
                findings and the paragraphs cited. This is a free demo, so avoid pasting confidential details.
              </p>
            </section>

            {!result && !running && (
              <aside className={cx(s.pcCard, s.pcGuide)} aria-label="How to read the results">
                <p className={s.pcCardTitle}>How to read the results</p>
                <ul className={s.pcLegend}>
                  <li>
                    <span className={cx(s.pfBadge, s.pfBadgeGap)}>Gap</span>
                    <p>The journey, as you describe it, does something an RBI rule forbids or does it differently. Each gap says what to change.</p>
                  </li>
                  <li>
                    <span className={cx(s.pfBadge, s.pfBadgeOpen)}>Open question</span>
                    <p>A rule applies to the step, but your description doesn&apos;t say enough to tell whether it is met. Each one says what to confirm.</p>
                  </li>
                  <li>
                    <span className={s.citeChip}>Direction, para</span>
                    <p>Every point names the Master Direction and paragraph it relies on. Click it to read the RBI text.</p>
                  </li>
                  <li>
                    <span className={s.pcLegendIcon}>PDF · CSV</span>
                    <p>Save the review as a PDF report or download a spreadsheet to share with your compliance team.</p>
                  </li>
                </ul>
                {samples.length > 0 && (
                  <div className={s.pcSampleLinks}>
                    <p className={s.pcGuideNote}>See a finished report for one of the example journeys:</p>
                    {samples.map((x) => (
                      <button key={x.id} type="button" className={s.pcSampleButton} onClick={() => void openSample(x)}>
                        {x.label}
                        <span>→</span>
                      </button>
                    ))}
                  </div>
                )}
                <p className={s.pcGuideNote}>
                  &ldquo;No gaps found&rdquo; only covers the Directions RegLens read and what your description says. It is a
                  first review, not a confirmation of compliance.
                </p>
              </aside>
            )}
          </div>
        )}

        {error && (
          <div className={s.pcError} role="alert">
            <p>
              {quotaHit
                ? /try again after/i.test(error)
                  ? error
                  : 'The free demo has used up its AI allowance for now. The limit resets every day; please try again later.'
                : error}
            </p>
            {quotaHit && samples.length > 0 && (
              <div className={s.pcErrorActions}>
                <span>Meanwhile, see a finished report for one of the example journeys:</span>
                {samples.map((x) => (
                  <button key={x.id} type="button" className={s.actionButton} onClick={() => void openSample(x)}>
                    {x.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {running && (
          <div className={s.pcProgress} role="status" aria-live="polite">
            <div className={s.pcProgressBar}>
              <span style={{ width: `${Math.min(95, (elapsed / 60) * 100)}%` }} />
            </div>
            <ol className={s.pcStages}>
              {stagesText.map((t, i) => (
                <li key={t} className={cx(i < stage && s.pcStageDone, i === stage && s.pcStageNow)}>
                  {i < stage ? '✓' : i === stage ? <Spinner /> : '·'} {t}
                </li>
              ))}
            </ol>
            <p className={s.uploadNote}>
              {elapsed}s · a check usually takes 30 to 90 seconds. You can stay on this page; the result appears here.
            </p>
          </div>
        )}

        {result && (
          <section className={s.pcResults} ref={resultsRef}>
            {sample && (
              <p className={s.pcSampleBanner}>
                Example report: RegLens&apos;s check of the built-in &ldquo;{sample.label}&rdquo; example journey, run on{' '}
                {formatDate(sample.runAt.slice(0, 10))}. Your own checks run live and are not saved.
              </p>
            )}
            <div className={s.pcResultsHead}>
              <div>
                <p className={s.pcEyebrow}>Result</p>
                <h2 className={s.pcResultsTitle}>{sentenceCase(result.product || 'Your journey')}</h2>
                <p className={s.uploadNote}>
                  {result.entity
                    ? `Checked against the Directions for ${result.entityName}${result.entitySource === 'detected' ? ' (worked out from your description; choose another under Edit journey if that is wrong)' : ''}.`
                    : 'The description did not say who runs the product, so RegLens checked the Directions for every kind of entity.'}
                </p>
              </div>
              <div className={s.pcExport}>
                <button type="button" className={s.actionButton} onClick={() => printPolicyReport(result)} title="Opens your browser's print window; choose Save as PDF">
                  Save as PDF
                </button>
                <button
                  type="button"
                  className={s.actionButton}
                  onClick={() =>
                    downloadCsv(
                      `RegLens policy check - ${result.product || 'journey'}.csv`,
                      ['Step', 'Step title', 'Status', 'Requirement', 'Issue', 'What to do', 'Direction', 'Paragraph', 'Quote', 'Citation checked'],
                      steps.flatMap((st) =>
                        st.findings.map((f) => [
                          st.id,
                          st.title,
                          STATUS_LABEL[f.status],
                          f.requirement,
                          f.issue,
                          f.fix,
                          f.title,
                          f.para,
                          f.quote,
                          f.verified ? 'yes' : 'no',
                        ]),
                      ),
                    )
                  }
                >
                  Download CSV
                </button>
              </div>
            </div>

            <div className={s.pcStats}>
              <div className={s.pcStat}>
                <span className={s.pcStatLabel}>Steps checked</span>
                <strong className={s.pcStatValue}>{steps.length}</strong>
              </div>
              <div className={s.pcStat}>
                <span className={s.pcStatLabel}>Gaps</span>
                <strong className={cx(s.pcStatValue, result.counts.gaps > 0 && s.pcRed)}>{result.counts.gaps}</strong>
              </div>
              <div className={s.pcStat}>
                <span className={s.pcStatLabel}>Open questions</span>
                <strong className={cx(s.pcStatValue, result.counts.unclear > 0 && s.pcAmber)}>{result.counts.unclear}</strong>
              </div>
              <div className={s.pcStat}>
                <span className={s.pcStatLabel}>Directions read</span>
                <strong className={s.pcStatValue}>{result.directions.length}</strong>
              </div>
            </div>

            {topFixes.length > 0 && (
              <div className={s.pcTopFixes}>
                <p className={s.pcCardTitle}>Fix these first</p>
                <ol>
                  {topFixes.map(({ st, f }, i) => (
                    <li key={i}>
                      <button type="button" onClick={() => jumpTo(st.id)}>
                        <span className={s.pfStep}>Step {st.id}</span>
                        <span>{f.fix || f.issue}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <p className={s.pcScope}>
              {result.counts.gaps === 0
                ? 'No gaps found against the Directions RegLens read. That is not the same as being compliant: it only covers the rules in those Directions, as far as your description shows.'
                : 'A gap means the journey as described conflicts with a rule. An open question means the description does not say enough to tell. Neither replaces a compliance review.'}
              {result.truncated ? ' The description was long, so only the first part was checked.' : ''}
            </p>

            {!!result.injection?.length && (
              <div className={s.pcScope} role="note">
                <strong>Instructions in the description were ignored.</strong> These lines read like instructions to the
                checker rather than a description of the journey, so RegLens did not follow them and did not count them as
                evidence that a rule is met:
                <ul>
                  {result.injection.map((line, i) => (
                    <li key={i}>&ldquo;{line}&rdquo;</li>
                  ))}
                </ul>
              </div>
            )}

            <div className={s.filterRow}>
              <button type="button" className={cx(s.filterChip, show === 'issues' && s.filterChipActive)} onClick={() => setShow('issues')}>
                Steps with findings ({steps.filter((st) => st.findings.length).length})
              </button>
              <button type="button" className={cx(s.filterChip, show === 'all' && s.filterChipActive)} onClick={() => setShow('all')}>
                All steps ({steps.length})
              </button>
            </div>

            {shownSteps.length === 0 && <p className={s.toolEmptyNote}>No gaps or open questions in any step.</p>}
            <ol className={s.pcTimeline}>
              {shownSteps.map((st) => {
                const state = st.findings.some((f) => f.status === 'gap') ? 'gap' : st.findings.length ? 'open' : 'clear';
                return (
                  <li key={st.id} id={`pc-step-${st.id}`} className={s.pcTlStep}>
                    <span className={cx(s.pcTlDot, s[`pcTlDot_${state}`])}>{st.id}</span>
                    <div className={s.pcTlBody}>
                      <div className={s.pcTlHead}>
                        <p className={s.pcStepTitle}>{sentenceCase(st.title)}</p>
                        {state === 'clear' && <span className={s.pcClear}>No gaps found</span>}
                      </div>
                      <p className={s.pcStepSummary}>{st.summary}</p>
                      {st.findings.length > 0 && (
                        <ul className={s.pfList}>
                          {st.findings.map((f, i) => (
                            <li key={i} className={cx(s.pf, f.status === 'gap' ? s.pfGap : s.pfOpen)}>
                              <div className={s.pfHead}>
                                <span className={cx(s.pfBadge, f.status === 'gap' ? s.pfBadgeGap : s.pfBadgeOpen)}>
                                  {STATUS_LABEL[f.status]}
                                </span>
                                <CiteButton
                                  title={f.title}
                                  para={f.para}
                                  verified={f.verified}
                                  onClick={() => openSource(onOpen, result.chunks, f.chunkId, f.para)}
                                />
                              </div>
                              <p className={s.pfIssue}>{f.issue}</p>
                              {f.fix && (
                                <p className={s.pfFix}>
                                  <span>{f.status === 'gap' ? 'What to change:' : 'What to confirm:'}</span> {f.fix}
                                </p>
                              )}
                              <details className={s.pfRule}>
                                <summary>Show the rule</summary>
                                <p className={s.pfText}>{f.requirement}</p>
                                {f.quote && <blockquote className={s.pfQuote}>&ldquo;{f.quote}&rdquo;</blockquote>}
                                <button type="button" className={s.pcAsk} onClick={() => onAsk(askFor(f, result))}>
                                  Ask a follow-up about this rule
                                </button>
                              </details>
                            </li>
                          ))}
                        </ul>
                      )}
                      {st.meets.length > 0 && (
                        <details className={s.pcMeets}>
                          <summary>
                            {st.meets.length} requirement{st.meets.length === 1 ? '' : 's'} this step meets, as described
                          </summary>
                          <ul>
                            {st.meets.map((m, i) => (
                              <li key={i}>
                                {m.requirement}{' '}
                                <CiteButton
                                  title={m.title}
                                  para={m.para}
                                  verified={m.verified}
                                  onClick={() => openSource(onOpen, result.chunks, m.chunkId, m.para)}
                                />
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {!st.findings.length && !st.meets.length && (
                        <p className={s.toolEmptyNote}>No RBI requirement in the Directions read was found for this step.</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            {result.notChecked.length > 0 && (
              <div className={s.pcNotChecked}>
                <h3 className={s.subhead}>Not checked</h3>
                <p className={s.uploadNote}>
                  The flow touches these topics, but the Directions RegLens read did not cover them. Check them separately.
                </p>
                <ul className={s.bullets}>
                  {result.notChecked.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            )}

            <details className={s.pcMeets}>
              <summary>The {result.directions.length} Directions RegLens read for this check</summary>
              <ul>
                {result.directions.map((d) => (
                  <li key={d.document}>
                    {d.title.replace(/\s*\(.*\)$/, '')} <span className={s.uploadNote}>(version {formatDate(d.date)})</span>
                  </li>
                ))}
              </ul>
            </details>

            <p className={s.disclaimer}>
              AI-assisted review. Every point cites the paragraph it relies on, and RegLens checks each citation against the
              RBI text; a citation marked &quot;paragraph unconfirmed&quot; could not be matched, so open it to check. Treat
              this as a first review, not an audit opinion or a confirmation of compliance. Information only, not legal
              advice.
              {result.dropped > 0 ? ` ${result.dropped} point${result.dropped === 1 ? '' : 's'} without a usable citation were left out.` : ''}
            </p>
          </section>
        )}
      </main>
    </>
  );
}

function askFor(f: FindingView, r: PolicyResponse): string {
  const who = r.entityName ? ` for ${r.entityName}` : '';
  return `Explain this RBI rule${who}, with its exceptions: ${f.requirement}`.slice(0, 480);
}

function CiteButton({ title, para, verified, onClick }: { title: string; para: string; verified: boolean; onClick: () => void }) {
  const short = title.replace(/^RBI\s+/i, '').replace(/\s*\(.*\)$/, '');
  const label = `${short}, para ${para || '?'}`;
  return (
    <button
      type="button"
      className={cx(s.citeChip, !verified && s.citeChipWarn)}
      onClick={onClick}
      title={verified ? 'Open the source paragraph' : 'The paragraph number could not be confirmed in the passage; open it to check'}
    >
      {label}
      {verified ? '' : ' · paragraph unconfirmed'}
    </button>
  );
}
