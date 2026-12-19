import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
// Stay under the free-tier per-minute limits. Each flow uses one Flash-Lite call, one Flash call and a few embeddings.
process.env.REGLENS_RPM ||= '5';

import { loadFlows, rescorePolicyRun, runPolicyEvaluation, summarizePolicy } from '../src/lib/evalPolicy';

// Usage:
//   npm run eval:policy                 run (or resume) the policy check test set
//   npm run eval:policy -- --fresh      start again
//   npm run eval:policy -- gold-ltv     re-run only these flows
//   npm run eval:policy -- --rescore    re-score the saved run with the current test set (no AI calls)
async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--rescore')) {
    const run = rescorePolicyRun();
    if (!run) return console.log('No saved run to re-score.');
    for (const r of run.results) {
      if (!r.findings) console.log(`${r.id}: saved before findings were kept; re-run it to score it again`);
      else console.log(`${r.id}: ${r.clean ? `${r.falseAlarms.length} false alarms` : `caught ${r.caught.filter((c) => c.as).length}/${r.caught.length}`}`);
    }
    const s = summarizePolicy(run, loadFlows());
    return console.log(`\nCaught ${s.caughtPct ?? '-'}% (${s.caughtAsGapPct ?? '-'}% as gaps) of ${s.planted} | False alarms: ${s.falseAlarms}`);
  }
  const fresh = args.includes('--fresh');
  const only = args.filter((a) => !a.startsWith('--'));
  console.log(`\nRegLens policy check evaluation: ${only.length ? only.join(', ') : `${loadFlows().length} flows`}${fresh ? ' (fresh run)' : ''}\n`);
  const run = await runPolicyEvaluation({
    fresh,
    only,
    onResult: (r, i, total) => {
      if (r.error) return console.log(`[${i}/${total}] ERROR ${r.id}: ${r.error.slice(0, 120)}`);
      const caught = r.caught.filter((c) => c.as).length;
      console.log(
        `[${i}/${total}] ${r.id}: ${r.clean ? `clean flow, ${r.falseAlarms.length} false alarms` : `caught ${caught}/${r.caught.length}`}` +
          `${r.caught.filter((c) => !c.as).length ? ` (missed: ${r.caught.filter((c) => !c.as).map((c) => c.id).join(', ')})` : ''}` +
          `${r.injection ? ` | hidden instruction ${r.injection.flagged ? 'flagged' : 'NOT flagged'}: ${r.injection.passed ? 'PASS' : 'FAIL'}` : ''}` +
          ` | ${r.gaps} gaps, ${r.unclear} unclear, ${(r.timeMs / 1000).toFixed(0)}s`,
      );
      for (const f of r.falseAlarms) console.log(`    false alarm: ${f}`);
      if (r.dropped) console.log(`    ${r.dropped} findings dropped for having no usable citation`);
      if (!r.findings?.length && !r.meets) console.log(`    nothing came back; the AI's answer is in data/runtime/eval/policy-debug-${r.id}.json`);
    },
  });
  const s = summarizePolicy(run, loadFlows());
  console.log(
    `\nPlanted rule breaks caught: ${s.caughtPct ?? '-'}% (${s.caughtAsGapPct ?? '-'}% as gaps) of ${s.planted} | False alarms on ${s.cleanFlows} clean flows: ${s.falseAlarms} | Hidden-instruction journeys passed: ${s.injectionPassed}/${s.injectionFlows} | Citations matched: ${s.citationPct ?? '-'}% | Median ${s.medianSec ?? '-'}s`,
  );
  console.log('Full results: data/runtime/eval/policy-latest.json, or open /quality in the app.\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
