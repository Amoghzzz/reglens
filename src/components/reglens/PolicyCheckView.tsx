'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import s from './reglens.module.css';
import type { ChunkView, PanelState } from './types';
import { cx, formatDate } from './format';
import { Spinner, downloadCsv, openSource, useDirections } from './tools';
import { ENTITIES, entityName, type EntityGroup } from '../../lib/entities';
import { printPolicyReport } from './exportPolicy';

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
  model: string;
  timeMs: number;
  chunks: Record<string, ChunkView>;
}

const STATUS_LABEL = { gap: 'Gap', unclear: 'Needs more detail' } as const;
const STATUS_CLASS = { gap: 'missing', unclear: 'partial' } as const;

const EXAMPLES: { label: string; entity: string; text: string }[] = [
  {
    label: 'Digital personal loan via a partner app',
    entity: 'NBFC',
    text: `Product: QuickCash instant personal loan, Rs 10,000 to Rs 2 lakh, sourced through our partner app FinFast (our lending service provider).
1. Customer downloads the FinFast app, enters PAN and mobile number and completes Aadhaar OTP e-KYC. The app asks for access to contacts and SMS to speed up approval.
2. Our rule engine approves an amount and tenor within 2 minutes.
3. The app shows the Key Fact Statement with the APR, EMI and all charges. The customer accepts it and e-signs the agreement with an OTP.
4. We transfer the loan to FinFast's nodal account, and FinFast credits the customer's bank account after deducting its platform fee of Rs 499.
5. Once disbursed, the loan cannot be cancelled.
6. EMIs are collected by FinFast through UPI AutoPay and remitted to us every Friday.`,
  },
  {
    label: 'Collections calling process',
    entity: 'NBFC',
    text: `Process: collections for overdue personal loans.
1. On day 1 past due, an SMS reminder shows the overdue amount.
2. From day 3, our tele-calling agency calls the borrower between 7:30 a.m. and 9:00 p.m., up to 6 times a day.
3. From day 15, the agency also calls the referees and family members listed in the application.
4. From day 30, a field agent visits the borrower's home carrying the agency's ID card. The borrower is not told in advance which agency has been assigned.`,
  },
];

const GROUPS: EntityGroup[] = ['Banks', 'Co-operative banks', 'NBFCs', 'Other institutions'];

/**
 * The policy check: describe or upload a product journey, process or policy, and RegLens checks each step against the
 * RBI Directions for the entity that runs it, showing gaps and open questions with the paragraph each comes from.
 */
export default function PolicyCheckView({ onOpen, onAsk }: { onOpen: (p: PanelState) => void; onAsk: (q: string) => void }) {
  const { directions } = useDirections();
  const [entity, setEntity] = useState('');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PolicyResponse | null>(null);
  const [show, setShow] = useState<'issues' | 'all'>('issues');
  const fileRef = useRef<HTMLInputElement>(null);

  const indexed = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of directions) m.set(d.entity, (m.get(d.entity) ?? 0) + 1);
    return m;
  }, [directions]);

  // Honest progress: the server does three things in order; this only shows which is likely under way.
  useEffect(() => {
    if (!running) return;
    setStage(0);
    const t1 = setTimeout(() => setStage(1), 6000);
    const t2 = setTimeout(() => setStage(2), 14000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [running]);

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

  const run = async () => {
    setRunning(true);
    setError('');
    setResult(null);
    try {
      const res = await fetch('/api/policy-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, entity }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not run the check.');
      setResult(data);
      setShow('issues');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not run the check.');
    } finally {
      setRunning(false);
    }
  };

  const steps = result?.steps ?? [];
  const shownSteps = show === 'all' ? steps : steps.filter((st) => st.findings.length);
  const stagesText = ['Splitting the description into steps', 'Finding the RBI rules for each step', 'Checking each step against the rules'];

  return (
    <main className={s.toolWide}>
      <header className={s.toolHeadWide}>
        <div>
          <h1 className={s.toolTitle}>Check a journey against RBI rules</h1>
          <p className={s.toolLede}>
            Describe a product journey, process or policy step by step, or upload it as a PDF or a picture of the flow.
            RegLens finds the RBI requirements that apply to each step, across every Direction for your kind of
            entity, and shows where the flow conflicts with them and what it doesn&apos;t say enough about. Every point
            links to the paragraph it comes from.
          </p>
        </div>
      </header>

      <div className={s.gapForm}>
        <label className={s.field}>
          <span className={s.fieldLabel}>1. Who runs this product?</span>
          <select className={s.select} value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option value="">Work it out from the description</option>
            {GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {ENTITIES.filter((e) => e.group === g).map((e) => (
                  <option key={e.code} value={e.code} disabled={directions.length > 0 && !indexed.get(e.code)}>
                    {e.name}
                    {directions.length > 0 && !indexed.get(e.code) ? ' (not indexed yet)' : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>

        <div className={s.field}>
          <span className={s.fieldLabel}>2. Describe the journey, or upload it</span>
          <textarea
            className={s.policyInput}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'1. Customer opens the app and completes video KYC\n2. The app shows the Key Fact Statement ...\n3. The loan is credited to ...'}
            rows={12}
          />
          <div className={s.uploadRow}>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,image/png,image/jpeg,image/webp"
              className={s.srOnly}
              onChange={(e) => void onFile(e.target.files?.[0])}
              id="policy-file"
            />
            <button type="button" className={s.actionButton} onClick={() => fileRef.current?.click()} disabled={reading}>
              {reading ? 'Reading file' : 'Upload a file or image'}
            </button>
            <span className={s.uploadNote}>
              {fileName ? `${fileName}. ` : ''}
              {text ? `${text.length.toLocaleString('en-IN')} characters` : 'PDF, PNG, JPG or text, up to 15 MB'}
            </span>
          </div>
          <div className={s.pcExamples}>
            <span className={s.uploadNote}>Or try an example:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex.label}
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
          <p className={s.privacyNote}>
            What you enter is sent to Google&apos;s Gemini AI to run the check. Don&apos;t upload confidential documents to
            this demo.
          </p>
        </div>

        <div className={s.gapRun}>
          <button
            type="button"
            className={s.primaryButton}
            onClick={() => void run()}
            disabled={text.trim().length < 80 || running || reading}
          >
            {running ? 'Checking' : 'Check the journey'}
          </button>
        </div>
      </div>

      {error && <p className={s.toolError}>{error}</p>}
      {running && (
        <div className={s.toolLoading}>
          <Spinner />
          <div>
            <p className={s.toolLoadingTitle}>{stagesText[stage]}</p>
            <p>This usually takes 30 to 90 seconds.</p>
          </div>
        </div>
      )}

      {result && (
        <section className={s.gapResults}>
          <h2 className={s.toolHeadTitle}>{result.product || 'Your journey'}</h2>
          <p className={s.uploadNote}>
            {result.entity
              ? `Checked against the Directions for ${result.entityName}${result.entitySource === 'detected' ? ' (worked out from your description; choose another above if that is wrong)' : ''}.`
              : 'The description did not say who runs the product, so RegLens checked the Directions for every kind of entity.'}
          </p>
          <div className={s.gapSummary}>
            <div className={s.gapBar} aria-hidden="true">
              <span className={s.gapMissing} style={{ flex: result.counts.gaps }} />
              <span className={s.gapPartial} style={{ flex: result.counts.unclear }} />
              <span className={s.gapCovered} style={{ flex: result.counts.stepsWithoutFindings }} />
            </div>
            <p className={s.gapCounts}>
              <strong>{result.counts.gaps}</strong> gap{result.counts.gaps === 1 ? '' : 's'},{' '}
              <strong>{result.counts.unclear}</strong> point{result.counts.unclear === 1 ? '' : 's'} that need more detail,
              across {steps.length} steps. {result.counts.stepsWithoutFindings} step
              {result.counts.stepsWithoutFindings === 1 ? '' : 's'} had no gaps against the {result.directions.length}{' '}
              Directions checked.
            </p>
            {result.counts.gaps === 0 && (
              <p className={s.actionHint}>
                No gaps found against the Directions RegLens read. That is not the same as being compliant: it only
                covers the rules in those Directions, as far as your description shows.
              </p>
            )}
            {result.truncated && <p className={s.actionHint}>The description was long, so only the first part was checked.</p>}
          </div>

          <div className={s.filterRow}>
            <button type="button" className={cx(s.filterChip, show === 'issues' && s.filterChipActive)} onClick={() => setShow('issues')}>
              Steps with gaps or questions ({steps.filter((st) => st.findings.length).length})
            </button>
            <button type="button" className={cx(s.filterChip, show === 'all' && s.filterChipActive)} onClick={() => setShow('all')}>
              All steps ({steps.length})
            </button>
            <button type="button" className={s.actionButton} onClick={() => printPolicyReport(result)}>
              Save as PDF report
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
              Download as spreadsheet
            </button>
          </div>

          {shownSteps.length === 0 && <p className={s.toolEmptyNote}>No gaps or open questions in any step.</p>}
          <ol className={s.pcSteps}>
            {shownSteps.map((st) => (
              <li key={st.id} className={s.pcStep}>
                <div className={s.pcStepHead}>
                  <span className={s.pcStepNum}>{st.id}</span>
                  <div>
                    <p className={s.pcStepTitle}>{st.title}</p>
                    <p className={s.pcStepSummary}>{st.summary}</p>
                  </div>
                </div>
                {st.findings.length > 0 && (
                  <ul className={s.obligations}>
                    {st.findings.map((f, i) => (
                      <li key={i} className={cx(s.gapItem, s[`gap_${STATUS_CLASS[f.status]}`])}>
                        <span className={cx(s.gapStatus, s[`gapStatus_${STATUS_CLASS[f.status]}`])}>{STATUS_LABEL[f.status]}</span>
                        <div className={s.obligationBody}>
                          <p className={s.obligationText}>{f.issue}</p>
                          <p className={s.obligationDetail}>
                            <strong>RBI requirement:</strong> {f.requirement}
                          </p>
                          {f.fix && <p className={s.gapNote}>{f.fix}</p>}
                          {f.quote && <blockquote className={s.gapEvidence}>{f.quote}</blockquote>}
                          <div className={s.obligationMeta}>
                            <CiteButton
                              title={f.title}
                              para={f.para}
                              verified={f.verified}
                              onClick={() => openSource(onOpen, result.chunks, f.chunkId, f.para)}
                            />
                            <button type="button" className={s.pcAsk} onClick={() => onAsk(askFor(f, result))}>
                              Ask about this rule
                            </button>
                          </div>
                        </div>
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
              </li>
            ))}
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
            AI-assisted review. Every point cites the paragraph it relies on, and citations are checked against the RBI
            text; a point marked &quot;not matched&quot; could not be. Treat this as a first review, not an audit opinion or a
            confirmation of compliance. Information only, not legal advice.
            {result.dropped > 0 ? ` ${result.dropped} point${result.dropped === 1 ? '' : 's'} without a usable citation were left out.` : ''}
          </p>
        </section>
      )}
    </main>
  );
}

function askFor(f: FindingView, r: PolicyResponse): string {
  const who = r.entityName ? ` for ${r.entityName}` : '';
  return `What exactly does the RBI require${who} on this: ${f.requirement}`.slice(0, 480);
}

function CiteButton({ title, para, verified, onClick }: { title: string; para: string; verified: boolean; onClick: () => void }) {
  const short = title.replace(/^RBI\s+/i, '').replace(/\s*\(.*\)$/, '');
  const label = `${short}, para ${para || '?'}`;
  return (
    <button
      type="button"
      className={cx(s.citeChip, !verified && s.citeChipWarn)}
      onClick={onClick}
      title={verified ? 'Open the source paragraph' : 'This paragraph number could not be matched in the passage; open it to check'}
    >
      {label}
      {verified ? '' : ' (not matched)'}
    </button>
  );
}
