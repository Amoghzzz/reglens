import { connection } from 'next/server';
import { loadLatestRun, loadQuestions, summarize } from '../../../lib/evaluate';
import { loadFlows, loadLatestPolicyRun, summarizePolicy } from '../../../lib/evalPolicy';

/** Latest evaluation runs (policy check and question answering) and their summaries, for the Quality page. */
export async function GET() {
  await connection();
  const questions = loadQuestions();
  const run = loadLatestRun();
  const flows = loadFlows();
  const policyRun = loadLatestPolicyRun();
  return Response.json({
    summary: summarize(run, questions),
    results: run?.results ?? [],
    questions,
    policy: { summary: summarizePolicy(policyRun, flows), results: policyRun?.results ?? [] },
  });
}
