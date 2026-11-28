import { loadSearchIndex, type ChunkMetadata } from './search';
import { entityName } from './entities';
import { tidyDirectionTitle } from './titles';

/** The Directions in the search index: one row per document, for the start screen, the update check and the policy check. */

export interface DirectionInfo {
  document: string;
  title: string;
  shortTitle: string;
  date: string;
  entity: string;
  entityName: string;
  chunks: number;
  words: number;
}

function titleOf(chunk: ChunkMetadata): string {
  return tidyDirectionTitle(chunk.contextLine.split('>')[0].replace(/[\[\]]/g, '').trim());
}

export function shortTitleOf(title: string): string {
  return title.replace(/^RBI\s+/i, '').replace(/\s+Directions\b.*$/i, '').trim() || title;
}

export function listDirections(): DirectionInfo[] {
  const { chunks } = loadSearchIndex();
  const map = new Map<string, DirectionInfo>();
  for (const c of chunks) {
    const d = map.get(c.document);
    if (d) {
      d.chunks++;
      d.words += c.wordCount || 0;
    } else {
      const title = titleOf(c);
      map.set(c.document, {
        document: c.document,
        title,
        shortTitle: shortTitleOf(title),
        date: c.date,
        entity: c.entity,
        entityName: entityName(c.entity),
        chunks: 1,
        words: c.wordCount || 0,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.entity.localeCompare(b.entity) || a.shortTitle.localeCompare(b.shortTitle));
}

/** Chunks by id, trimmed for the browser (so it can open the source paragraph). */
export function chunksById(ids: Iterable<string>): Record<string, unknown> {
  const want = new Set(ids);
  const out: Record<string, unknown> = {};
  for (const c of loadSearchIndex().chunks) {
    if (!want.has(c.id)) continue;
    out[c.id] = {
      id: c.id,
      document: c.document,
      contextLine: c.contextLine,
      chapter: c.chapter,
      sections: c.sections ?? [],
      pageRange: c.pageRange,
      paragraphNumbers: c.paragraphNumbers ?? [],
      date: c.date,
      entity: c.entity,
      sourceUrl: c.sourceUrl,
      text: c.text,
    };
  }
  return out;
}
