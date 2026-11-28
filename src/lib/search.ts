import fs from 'fs';
import path from 'path';
import { GoogleGenerativeAI, TaskType } from '@google/generative-ai';
import { EMBEDDING_MODEL_NAME } from './embeddings';

export interface ChunkMetadata {
  id: string;
  document: string;
  regulator: string;
  entity: string;
  topic: string;
  date: string;
  startPage: number;
  endPage: number;
  pageRange: string;
  spansPages: boolean;
  paragraphNumbers: string[];
  chapter: string;
  section: string;
  sections: string[];
  contextLine: string;
  /** Set for Directions read from their rbi.org.in web page; their pageRange is "web". */
  sourceUrl?: string;
  text: string;
  /** Older indexes only: the text that was embedded. Newer ones keep just its fingerprint. */
  textToEmbed?: string;
  embedHash?: string;
  wordCount: number;
}

export interface SearchResult {
  chunk: ChunkMetadata;
  score: number;
  vectorScore: number;
  bm25Score: number;
  rank: number;
  /** Why a passage was added beyond normal ranking: followed from a cross-reference. */
  via?: 'crossref';
  /**
   * Other kinds of entity whose Direction has the same paragraph, near word for word (the RBI issues one set of
   * Directions per kind of entity, so most topics repeat). Only set when the search covered several kinds.
   */
  alsoIn?: string[];
}

let cachedChunks: ChunkMetadata[] | null = null;
let cachedVectors: Float32Array | null = null;
let cachedNorms: Float32Array | null = null;
/** Length of each stored vector, read from the files (768 after `npm run ingest`, 3072 in older indexes). */
let VECTOR_DIM = 3072;

export function loadSearchIndex(): { chunks: ChunkMetadata[]; vectors: Float32Array; norms: Float32Array; dim: number } {
  if (cachedChunks && cachedVectors && cachedNorms) {
    return { chunks: cachedChunks, vectors: cachedVectors, norms: cachedNorms, dim: VECTOR_DIM };
  }

  const chunksPath = path.resolve(process.cwd(), 'data/chunks.json');
  const vectorsPath = path.resolve(process.cwd(), 'data/vectors.bin');

  if (!fs.existsSync(chunksPath) || !fs.existsSync(vectorsPath)) {
    throw new Error(`Index files not found at ${chunksPath} or ${vectorsPath}. Run 'npm run ingest' first.`);
  }

  const chunksRaw = fs.readFileSync(chunksPath, 'utf8');
  cachedChunks = JSON.parse(chunksRaw);

  const binBuffer = fs.readFileSync(vectorsPath);
  cachedVectors = new Float32Array(
    binBuffer.buffer,
    binBuffer.byteOffset,
    binBuffer.byteLength / Float32Array.BYTES_PER_ELEMENT
  );

  const count = cachedChunks!.length;
  if (!count || cachedVectors.length % count !== 0) {
    throw new Error('data/vectors.bin does not match data/chunks.json. Run `npm run ingest` again.');
  }
  VECTOR_DIM = cachedVectors.length / count;
  cachedNorms = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    let sumSq = 0;
    const offset = i * VECTOR_DIM;
    for (let d = 0; d < VECTOR_DIM; d++) {
      const val = cachedVectors[offset + d];
      sumSq += val * val;
    }
    cachedNorms[i] = Math.sqrt(sumSq) || 1e-9;
  }

  return { chunks: cachedChunks!, vectors: cachedVectors, norms: cachedNorms, dim: VECTOR_DIM };
}

/**
 * Tokenize string into clean search terms
 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 1);
}

/**
 * BM25 Implementation
 */
export class BM25Index {
  private docLengths: number[];
  private avgdl: number;
  private df: Map<string, number>;
  private docTermFreqs: Map<string, number>[];
  private N: number;
  private k1: number = 1.2;
  private b: number = 0.75;

  constructor(documents: string[]) {
    this.N = documents.length;
    this.docLengths = new Array(this.N);
    this.df = new Map();
    this.docTermFreqs = new Array(this.N);

    let totalLength = 0;
    for (let i = 0; i < this.N; i++) {
      const tokens = tokenize(documents[i]);
      this.docLengths[i] = tokens.length;
      totalLength += tokens.length;

      const tf = new Map<string, number>();
      for (const token of tokens) {
        tf.set(token, (tf.get(token) || 0) + 1);
      }
      this.docTermFreqs[i] = tf;

      // Update doc frequency
      for (const term of tf.keys()) {
        this.df.set(term, (this.df.get(term) || 0) + 1);
      }
    }
    this.avgdl = totalLength / (this.N || 1);
  }

  public score(query: string): Float32Array {
    const scores = new Float32Array(this.N);
    const queryTokens = tokenize(query);
    const queryLower = query.toLowerCase();

    // Check for exact phrase or paragraph numbers in query
    const paraMatch = queryLower.match(/(?:para(?:graph)?|section)\s+(\d+[A-Z]?)/);
    const targetPara = paraMatch ? paraMatch[1] : null;

    for (const term of queryTokens) {
      const docFreq = this.df.get(term) || 0;
      if (docFreq === 0) continue;

      // Robertson-Spärck Jones IDF
      const idf = Math.log(1 + (this.N - docFreq + 0.5) / (docFreq + 0.5));

      for (let i = 0; i < this.N; i++) {
        const tf = this.docTermFreqs[i].get(term) || 0;
        if (tf === 0) continue;

        const numerator = tf * (this.k1 + 1);
        const denominator = tf + this.k1 * (1 - this.b + this.b * (this.docLengths[i] / this.avgdl));
        scores[i] += idf * (numerator / denominator);
      }
    }

    // Exact phrase and paragraph number boosting
    for (let i = 0; i < this.N; i++) {
      if (targetPara && (this.docTermFreqs[i].has(targetPara) || this.docTermFreqs[i].has(`para ${targetPara}`))) {
        scores[i] *= 1.3;
      }
    }

    return scores;
  }
}

let cachedBM25: BM25Index | null = null;

export function getBM25Index(chunks: ChunkMetadata[]): BM25Index {
  if (!cachedBM25) {
    const docs = chunks.map(c => `${c.contextLine}\n${c.text}`);
    cachedBM25 = new BM25Index(docs);
  }
  return cachedBM25;
}

interface QueryCache {
  [query: string]: number[];
}

const CACHE_FILE = path.resolve(process.cwd(), 'data/query_cache.json');
let queryCache: QueryCache | null = null;

function loadQueryCache(): QueryCache {
  if (queryCache) return queryCache;
  if (fs.existsSync(CACHE_FILE)) {
    try {
      queryCache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      return queryCache!;
    } catch {
      queryCache = {};
    }
  } else {
    queryCache = {};
  }
  return queryCache!;
}

function saveQueryCache(query: string, vec: number[]) {
  const cache = loadQueryCache();
  cache[query.trim().toLowerCase()] = vec;
  try {
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
  } catch (err) {
    console.error('Failed to save query cache:', err);
  }
}

/** Finds chunks of a Direction (matched loosely by title) that contain the given paragraph numbers. */
export function findParagraphChunks(titleHint: string, paras: string[], entities?: string[]): ChunkMetadata[] {
  const { chunks: all } = loadSearchIndex();
  // A cross-reference points to the Direction for the same kind of entity as the passage it is in.
  const chunks = entities?.length ? all.filter((c) => entities.includes(c.entity)) : all;
  const norm = (s: string) =>
    s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(rbi|reserve bank of india|non-banking financial companies|directions?|master|for|nbfcs?|the|of|and|on)\b/g, ' ').replace(/[^a-z0-9]+/g, '');
  const want = norm(titleHint);
  if (!want) return [];
  const docChunks = chunks.filter((c) => {
    const t = norm(c.contextLine.split('>')[0]) || norm(c.topic);
    return t && (t.includes(want) || want.includes(t));
  });
  const out: ChunkMetadata[] = [];
  for (const p of paras) {
    const hit = docChunks.find(
      (c) => c.paragraphNumbers.includes(p) || new RegExp(`(^|\\n)\\s*(?:\\d+\\[)?${p}\\]?\\.\\s`).test(c.text)
    );
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

/**
 * Breadth + depth for list questions (input must already be sorted best-first):
 * the top K passages overall, plus the best passage from every document not already covered.
 */
function bestPerDocument(sorted: SearchResult[], topK: number): SearchResult[] {
  const out = sorted.slice(0, topK);
  const seen = new Set(out.map((r) => r.chunk.document));
  for (const r of sorted.slice(topK)) {
    if (seen.has(r.chunk.document)) continue;
    seen.add(r.chunk.document);
    out.push(r);
  }
  return out;
}

/** Words that differ between the per-entity copies of the same Direction, ignored when comparing passages. */
const ENTITY_WORDS =
  /\b(?:nbfcs?|non[-\s]?banking financial compan(?:y|ies)|banks?|small finance|payments?|local area|regional rural|urban|rural|state|central|co-?operative|commercial|scheduled|housing finance compan(?:y|ies)|hfcs?|sfbs?|ucbs?|rrbs?|labs?|aifis?|arcs?|all india financial institutions?|asset reconstruction compan(?:y|ies)|credit information compan(?:y|ies)|regulated entit(?:y|ies)|res?)\b/g;

function fingerprint(text: string): Set<string> {
  const words = text.toLowerCase().replace(ENTITY_WORDS, ' ').match(/[a-z0-9]{3,}/g) ?? [];
  return new Set(words);
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both / Math.min(a.size, b.size);
}

/**
 * When a search spans several kinds of entity, the same paragraph often comes back once per kind (the RBI's
 * Directions for banks, NBFCs and co-operative banks repeat most topics). Keep the best-ranked copy and record the
 * other kinds in `alsoIn`, so the answer gets distinct rules instead of eight copies of one.
 */
function collapseCopies(sorted: SearchResult[], look = 80): SearchResult[] {
  const head = sorted.slice(0, look);
  const kept: { r: SearchResult; fp: Set<string> }[] = [];
  for (const r of head) {
    const fp = fingerprint(r.chunk.text);
    const twin = kept.find((k) => k.r.chunk.entity !== r.chunk.entity && overlap(k.fp, fp) >= 0.85);
    if (twin) {
      const also = (twin.r.alsoIn ??= []);
      if (!also.includes(r.chunk.entity)) also.push(r.chunk.entity);
      continue;
    }
    kept.push({ r: { ...r, alsoIn: undefined }, fp });
  }
  return [...kept.map((k) => k.r), ...sorted.slice(look)];
}

export interface SearchOptions {
  /** List questions: the top K passages plus the best passage from each other Direction. */
  perDocument?: boolean;
  /** Only search Directions for these kinds of entity (codes from lib/entities). Empty or missing: all. */
  entities?: string[];
  /** Upper limit on passages returned in perDocument mode. */
  maxResults?: number;
}

/** Truncates a query vector to the stored length (Gemini embeddings keep their meaning when shortened). */
function fitVector(vec: number[], dim: number): number[] {
  return vec.length > dim ? vec.slice(0, dim) : vec;
}

/**
 * Hybrid search: vector similarity and BM25 combined by Reciprocal Rank Fusion (RRF), optionally limited to some
 * kinds of entity. Falls back to BM25 alone when the query cannot be embedded.
 */
export async function hybridSearch(
  query: string,
  topK: number = 8,
  apiKey?: string,
  options: SearchOptions = {},
): Promise<SearchResult[]> {
  const { chunks, vectors, norms, dim } = loadSearchIndex();
  const bm25 = getBM25Index(chunks);
  const allowed = options.entities?.length ? new Set(options.entities) : null;
  const candidates: number[] = [];
  for (let i = 0; i < chunks.length; i++) if (!allowed || allowed.has(chunks[i].entity)) candidates.push(i);
  // A kind of entity RegLens has no Directions for yet: nothing to return (never another kind's rules instead).
  if (!candidates.length) return [];
  const multiEntity = new Set(candidates.map((i) => chunks[i].entity)).size > 1;

  // 1. Query vector (cached on disk, since embedding calls use free-tier quota)
  let qVec: number[] | null = null;
  const cache = loadQueryCache();
  const normalizedQuery = query.trim().toLowerCase();
  if (cache[normalizedQuery]) {
    qVec = cache[normalizedQuery];
  } else {
    const key = apiKey || process.env.GEMINI_API_KEY?.trim();
    if (key) {
      try {
        const genAI = new GoogleGenerativeAI(key);
        const embeddingModel = genAI.getGenerativeModel({ model: EMBEDDING_MODEL_NAME });
        const embedRes = await embeddingModel.embedContent({
          content: { role: 'user', parts: [{ text: query }] },
          taskType: TaskType.RETRIEVAL_QUERY,
        });
        qVec = embedRes.embedding.values;
        saveQueryCache(query, fitVector(qVec, dim));
      } catch (err: any) {
        console.warn(`Vector embedding fallback to BM25 (${err.message || 'quota exceeded'}).`);
      }
    }
  }

  // 2. BM25
  const bm25Scores = bm25.score(query);

  let ranked: SearchResult[];
  if (qVec && qVec.length >= dim) {
    const q = fitVector(qVec, dim);
    let qNormSq = 0;
    for (let d = 0; d < dim; d++) qNormSq += q[d] * q[d];
    const qNorm = Math.sqrt(qNormSq) || 1e-9;

    const vectorScores = new Map<number, number>();
    for (const i of candidates) {
      let dot = 0;
      const offset = i * dim;
      for (let d = 0; d < dim; d++) dot += q[d] * vectors[offset + d];
      vectorScores.set(i, dot / (qNorm * norms[i]));
    }
    const vRank = new Map<number, number>();
    [...candidates].sort((a, b) => vectorScores.get(b)! - vectorScores.get(a)!).forEach((i, r) => vRank.set(i, r + 1));
    const bRank = new Map<number, number>();
    [...candidates].sort((a, b) => bm25Scores[b] - bm25Scores[a]).forEach((i, r) => bRank.set(i, r + 1));

    const RRF_K = 60;
    ranked = candidates.map((i) => ({
      chunk: chunks[i],
      score: 1 / (RRF_K + vRank.get(i)!) + 1 / (RRF_K + bRank.get(i)!),
      vectorScore: vectorScores.get(i)!,
      bm25Score: bm25Scores[i],
      rank: 0,
    }));
  } else {
    ranked = candidates.map((i) => ({ chunk: chunks[i], score: bm25Scores[i], vectorScore: 0, bm25Score: bm25Scores[i], rank: 0 }));
  }
  ranked.sort((a, b) => b.score - a.score);
  if (multiEntity) ranked = collapseCopies(ranked, options.perDocument ? 400 : 80);

  let top = options.perDocument ? bestPerDocument(ranked, topK) : ranked.slice(0, topK);
  if (options.perDocument && options.maxResults) top = top.slice(0, options.maxResults);
  top.forEach((r, idx) => (r.rank = idx + 1));
  return top;
}

/**
 * Some Directions are published ahead of the date they take effect (for example commercial banks' new asset
 * classification and provisioning rules from 1 April 2027), and one set is titled "Forthcoming Instructions".
 * Returns a note for prompts when a chunk's rules are not in force yet, else ''.
 */
export function notInForceNote(chunk: ChunkMetadata, today = new Date().toISOString().slice(0, 10)): string {
  if (/forthcoming/i.test(chunk.topic)) return 'NOT YET IN FORCE: forthcoming instructions, check each one\'s effective date';
  return chunk.date > today ? `NOT YET IN FORCE: applies from ${chunk.date}` : '';
}
