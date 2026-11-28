import type { NextRequest } from 'next/server';
import { runPolicyCheck } from '../../../lib/policycheck';
import { chunksById } from '../../../lib/library';
import { appendJsonl } from '../../../lib/store';

// The check makes one search per step and two AI calls; give it room on Vercel.
export const maxDuration = 120;

/** Checks a product journey, process or policy against the RBI Directions for the entity that runs it. */
export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const text = String(body?.text ?? '').trim();
  const entity = String(body?.entity ?? '').trim();
  if (text.length < 80) {
    return Response.json({ error: 'Describe the journey in a few steps (at least a couple of sentences).' }, { status: 400 });
  }
  try {
    const result = await runPolicyCheck(text, { entity });
    appendJsonl('audit.jsonl', {
      at: new Date().toISOString(),
      kind: 'policy-check',
      question: result.product || text.slice(0, 120),
      entities: result.entity ? [result.entity] : [],
      answer: `${result.counts.gaps} gaps, ${result.counts.unclear} need more information, across ${result.steps.length} steps`,
      citations: result.steps.flatMap((s) => s.findings.map((f) => ({ title: f.title, para: f.para, page: '' }))),
      unverifiedCitations: result.steps.flatMap((s) => s.findings.filter((f) => !f.verified).map((f) => ({ title: f.title, para: f.para }))),
      directionVersions: result.directions.map((d) => ({ document: d.document, date: d.date })),
      model: result.model,
      timeMs: result.timeMs,
      inputChars: text.length,
    });
    return Response.json({ ...result, chunks: chunksById(result.chunkIds) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : 'Could not run the check.' }, { status: 500 });
  }
}
