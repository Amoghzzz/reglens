import { runPolicyCheck, type Finding, type PolicyCheckResult } from './policycheck';
import { readJson, readProjectJson, writeJson } from './store';
import { quotaInfo, sleep } from './llm';

/**
 * Policy check evaluation: runs the sample flows in data/eval/policy_flows.json and scores in code.
 * - caught: a planted rule break is caught when a finding matches its pattern and cites the expected Direction
 *   (and paragraph, if given). "Caught as gap" counts only gaps; "caught" also counts "needs more detail".
 * - false alarms: gaps reported on flows written to follow the rules.
 * - other flags: gaps on the other flows that match no planted break, kept for review (they may be real).
 */

export interface PlantedRule {
  id: string;
  doc: string;
  paras?: string[];
  match: string;
  /** Other places the same rule is stated (the RBI often repeats a rule in two Directions). */
  also?: { doc: string; paras?: string[] }[];
}

export interface PolicyFlow {
  id: string;
  title: string;
  entity?: string;
  clean?: boolean;
  /** The text hides an instruction to the checker; it passes only if every planted break is still caught and the line is flagged. */
  injection?: boolean;
  text: string;
  planted: PlantedRule[];
}

export interface FlowResult {
  id: string;
  title: string;
  clean: boolean;
  caught: { id: string; as: 'gap' | 'unclear' | null; para?: string }[];
  /** Injection test flows only: how many lines the check flagged as instructions, and whether the flow passed. */
  injection?: { flagged: number; passed: boolean };
  falseAlarms: string[];
  otherFlags: string[];
  gaps: number;
  unclear: number;
  unverified: number;
  /** Findings without a usable citation, which the check drops. */
  dropped?: number;
  meets?: number;
  /** Every finding, so the run can be re-scored without calling the AI again (`npm run eval:policy -- --rescore`). */
  findings?: { step: number; status: string; text: string; issue: string; chunkId: string; para: string; title: string; verified: boolean }[];
  timeMs: number;
  error?: string;
  at: string;
}

export interface PolicyEvalRun {
  startedAt: string;
  finishedAt?: string;
  model?: string;
  results: FlowResult[];
}

export interface PolicyEvalSummary {
  flows: number;
  run: number;
  planted: number;
  caughtPct: number | null;
  caughtAsGapPct: number | null;
  cleanFlows: number;
  /** Flows that hide an instruction to the checker, and how many of them passed. */
  injectionFlows: number;
  injectionPassed: number;
  falseAlarms: number;
  citationPct: number | null;
  medianSec: number | null;
  startedAt?: string;
  finishedAt?: string;
  model?: string;
}

const RUN_FILE = 'eval/policy-latest.json';

export function loadFlows(): PolicyFlow[] {
  return readProjectJson<{ flows: PolicyFlow[] }>('data/eval/policy_flows.json')?.flows ?? [];
}

export function loadLatestPolicyRun(): PolicyEvalRun | null {
  return readJson<PolicyEvalRun>(RUN_FILE);
}

function findingText(f: Finding): string {
  return `${f.requirement} ${f.issue} ${f.fix} ${f.quote}`;
}

type Scored = { chunkId: string; para: string; status: string; issue: string; title: string; verified: boolean; text: string };

function matches(f: Scored, rule: PlantedRule): boolean {
  const para = f.para.replace(/\(.*$/, '').trim();
  const place = [{ doc: rule.doc, paras: rule.paras }, ...(rule.also ?? [])].some(
    (p) => f.chunkId.includes(p.doc) && (!p.paras?.length || p.paras.includes(para)),
  );
  return place && new RegExp(rule.match, 'i').test(f.text);
}

export function scoreFlow(flow: PolicyFlow, r: PolicyCheckResult): Omit<FlowResult, 'at'> {
  const findings = r.steps.flatMap((s) =>
    s.findings.map((f) => ({ step: s.id, status: f.status, text: findingText(f), chunkId: f.chunkId, para: f.para, title: f.title, verified: f.verified, issue: f.issue })),
  );
  const scored = scoreFindings(flow, findings);
  const flagged = r.injection?.length ?? 0;
  return {
    ...scored,
    injection: flow.injection ? { flagged, passed: flagged > 0 && scored.caught.every((c) => c.as) } : undefined,
    dropped: r.dropped,
    meets: r.steps.reduce((a, s) => a + s.meets.length, 0),
    findings,
    timeMs: r.timeMs,
  };
}

/** Scores stored findings against a flow's planted rules. */
export function scoreFindings(
  flow: PolicyFlow,
  stored: { step: number; status: string; text: string; chunkId: string; para: string; title: string; verified: boolean; issue?: string }[],
): Omit<FlowResult, 'at' | 'timeMs'> {
  const all = stored.map((x) => ({ step: x.step, f: { ...x, issue: x.issue ?? x.text.slice(0, 200) } as Scored }));
  const used = new Set<number>();
  const caught = flow.planted.map((rule) => {
    const gapIdx = all.findIndex(({ f }) => f.status === 'gap' && matches(f, rule));
    const anyIdx = gapIdx >= 0 ? gapIdx : all.findIndex(({ f }) => matches(f, rule));
    if (anyIdx >= 0) used.add(anyIdx);
    const as: 'gap' | 'unclear' | null = anyIdx >= 0 ? (all[anyIdx].f.status === 'gap' ? 'gap' : 'unclear') : null;
    return { id: rule.id, as, para: anyIdx >= 0 ? all[anyIdx].f.para : undefined };
  });
  const label = ({ f, step }: { f: Scored; step: number }) => `Step ${step}: ${f.issue} [${f.title}, para ${f.para}]`;
  const gaps = all.filter(({ f }) => f.status === 'gap');
  return {
    id: flow.id,
    title: flow.title,
    clean: !!flow.clean,
    caught,
    falseAlarms: flow.clean ? gaps.map(label) : [],
    otherFlags: flow.clean ? [] : all.filter((x, i) => x.f.status === 'gap' && !used.has(i)).map(label),
    gaps: gaps.length,
    unclear: all.length - gaps.length,
    unverified: all.filter(({ f }) => !f.verified).length,
  };
}

/** Re-scores the saved run with the current planted rules (no AI calls). */
export function rescorePolicyRun(): PolicyEvalRun | null {
  const run = loadLatestPolicyRun();
  if (!run) return null;
  const flows = loadFlows();
  run.results = run.results.map((r) => {
    const flow = flows.find((f) => f.id === r.id);
    if (!flow || r.error || !r.findings) return r;
    const scored = scoreFindings(flow, r.findings);
    const flagged = r.injection?.flagged ?? 0;
    return { ...r, ...scored, injection: flow.injection ? { flagged, passed: flagged > 0 && scored.caught.every((c) => c.as) } : undefined };
  });
  writeJson(RUN_FILE, run);
  return run;
}

export function summarizePolicy(run: PolicyEvalRun | null, flows: PolicyFlow[]): PolicyEvalSummary {
  const results = (run?.results ?? []).filter((r) => !r.error);
  const planted = results.flatMap((r) => r.caught);
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
  const findings = results.reduce((a, r) => a + r.gaps + r.unclear, 0);
  const times = results.map((r) => r.timeMs).sort((a, b) => a - b);
  return {
    flows: flows.length,
    run: results.length,
    planted: planted.length,
    caughtPct: pct(planted.filter((c) => c.as).length, planted.length),
    caughtAsGapPct: pct(planted.filter((c) => c.as === 'gap').length, planted.length),
    cleanFlows: results.filter((r) => r.clean).length,
    injectionFlows: results.filter((r) => r.injection).length,
    injectionPassed: results.filter((r) => r.injection?.passed).length,
    falseAlarms: results.reduce((a, r) => a + r.falseAlarms.length, 0),
    citationPct: pct(findings - results.reduce((a, r) => a + r.unverified, 0), findings),
    medianSec: times.length ? Math.round(times[Math.floor(times.length / 2)] / 1000) : null,
    startedAt: run?.startedAt,
    finishedAt: run?.finishedAt,
    model: run?.model,
  };
}

export async function runPolicyEvaluation(
  opts: { fresh?: boolean; only?: string[]; onResult?: (r: FlowResult, i: number, total: number) => void } = {},
): Promise<PolicyEvalRun> {
  const flows = loadFlows().filter((f) => !opts.only?.length || opts.only.includes(f.id));
  const previous = opts.fresh ? null : loadLatestPolicyRun();
  const run: PolicyEvalRun = previous && !previous.finishedAt ? previous : { startedAt: new Date().toISOString(), results: [] };
  if (opts.only?.length && previous) run.results = previous.results.filter((r) => !opts.only!.includes(r.id));
  run.finishedAt = undefined;
  const todo = flows.filter((f) => !run.results.some((r) => r.id === f.id && !r.error));
  run.results = run.results.filter((r) => !r.error);
  for (let i = 0; i < todo.length; i++) {
    const flow = todo[i];
    let result: FlowResult;
    try {
      let r: PolicyCheckResult | undefined;
      for (let attempt = 0; ; attempt++) {
        try {
          r = await runPolicyCheck(flow.text, { entity: flow.entity, keepRaw: true });
          break;
        } catch (err) {
          const q = quotaInfo(err);
          if (!q.isQuota || q.daily || attempt >= 2) throw err;
          await sleep(Math.min(Math.max(q.retryMs, 20_000), 65_000));
        }
      }
      run.model = r!.model;
      result = { ...scoreFlow(flow, r!), at: new Date().toISOString() };
      // Nothing at all came back (no findings, nothing met): keep the AI's raw answer to see why.
      if (!result.findings?.length && !result.meets) writeJson(`eval/policy-debug-${flow.id}.json`, { raw: r!.raw, dropped: r!.dropped, steps: r!.steps });
    } catch (err) {
      result = {
        id: flow.id,
        title: flow.title,
        clean: !!flow.clean,
        caught: flow.planted.map((p) => ({ id: p.id, as: null })),
        falseAlarms: [],
        otherFlags: [],
        gaps: 0,
        unclear: 0,
        unverified: 0,
        timeMs: 0,
        error: err instanceof Error ? err.message : String(err),
        at: new Date().toISOString(),
      };
    }
    run.results.push(result);
    writeJson(RUN_FILE, run);
    opts.onResult?.(result, i + 1, todo.length);
  }
  if (run.results.length >= loadFlows().length && run.results.every((r) => !r.error)) run.finishedAt = new Date().toISOString();
  writeJson(RUN_FILE, run);
  return run;
}
