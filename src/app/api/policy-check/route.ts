import type { NextRequest } from 'next/server';
import { runPolicyCheck } from '../../../lib/policycheck';
import { DailyLimitError } from '../../../lib/llm';
import { chunksById } from '../../../lib/library';
import fs from 'fs';
import path from 'path';
import { appendJsonl } from '../../../lib/store';
import { exampleFor } from '../../../lib/policyExamples';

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
      // Only the short product name RegLens gives the journey is logged, never the text the user pasted.
      question: result.product || 'Untitled journey',
      entities: result.entity ? [result.entity] : [],
      answer: `${result.counts.gaps} gaps, ${result.counts.unclear} need more information, across ${result.steps.length} steps`,
      citations: result.steps.flatMap((s) => s.findings.map((f) => ({ title: f.title, para: f.para, page: '' }))),
      unverifiedCitations: result.steps.flatMap((s) => s.findings.filter((f) => !f.verified).map((f) => ({ title: f.title, para: f.para }))),
      directionVersions: result.directions.map((d) => ({ document: d.document, date: d.date })),
      model: result.model,
      timeMs: result.timeMs,
      inputChars: text.length,
    });
    const response = { ...result, chunks: chunksById(result.chunkIds) };
    saveSample(text, entity, response);
    return Response.json(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not run the check.';
    // The free Gemini tier has daily limits; tell the page so it can offer a saved sample report instead.
    const quota = err instanceof DailyLimitError || /429|quota|RESOURCE_EXHAUSTED|rate limit/i.test(message);
    return Response.json({ error: message, quota }, { status: quota ? 429 : 500 });
  }
}

/**
 * On a local run (npm run dev), a check of one of the example journeys, with the example's entity, is saved as that
 * example's sample report in data/samples, so the live site can show a real result instantly. Commit the file to
 * publish it. On Vercel the project folder is read-only, so nothing is saved there.
 */
function saveSample(text: string, entity: string, response: object) {
  if (process.env.NODE_ENV !== 'development') return;
  const ex = exampleFor(text);
  if (!ex || (entity && entity !== ex.entity)) return;
  try {
    const dir = path.resolve(process.cwd(), 'data/samples');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${ex.id}.json`), JSON.stringify({ id: ex.id, runAt: new Date().toISOString(), response }), 'utf8');
  } catch {
    // Saving a sample is a convenience; never fail the check over it.
  }
}
