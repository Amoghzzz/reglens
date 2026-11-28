import { connection } from 'next/server';
import { listDirections } from '../../../lib/library';

/** The indexed Directions, one row each, with the kind of entity they are for. */
export async function GET() {
  // Read fresh data on every request (otherwise Next.js may prerender this at build time).
  await connection();
  try {
    return Response.json({ directions: listDirections() });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : 'Could not list Directions.' }, { status: 500 });
  }
}
