import { connection } from 'next/server';
import { readProjectJson } from '../../../lib/store';
import { POLICY_EXAMPLES } from '../../../lib/policyExamples';

interface Sample {
  id: string;
  runAt: string;
  response: unknown;
}

/**
 * Saved real results of the example journeys (data/samples/<id>.json, made by running an example locally).
 * GET /api/policy-sample          which examples have a saved report, and when each was run
 * GET /api/policy-sample?id=...   one saved report
 */
export async function GET(req: Request) {
  await connection();
  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    const available = POLICY_EXAMPLES.map((e) => {
      const s = readProjectJson<Sample>(`data/samples/${e.id}.json`);
      return s ? { id: e.id, label: e.label, runAt: s.runAt } : null;
    }).filter(Boolean);
    return Response.json({ available });
  }
  if (!POLICY_EXAMPLES.some((e) => e.id === id)) return Response.json({ error: 'Unknown sample.' }, { status: 404 });
  const s = readProjectJson<Sample>(`data/samples/${id}.json`);
  if (!s) return Response.json({ error: 'No saved report for this example yet.' }, { status: 404 });
  return Response.json(s);
}
