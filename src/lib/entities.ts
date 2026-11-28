// The kinds of RBI-regulated entity RegLens covers. Shared by the browser and the server (no server-only imports).
//
// Since the RBI's consolidation of 28 Nov 2025, each kind of entity has its own set of Master Directions, so the
// same topic (KYC, say) exists once per kind, with near-identical text. Every Direction file is named
// RBI_<CODE>_<Topic>_<date>, and each chunk carries that code as `entity`.

export type EntityGroup = 'Banks' | 'Co-operative banks' | 'NBFCs' | 'Other institutions';

export interface EntityInfo {
  code: string;
  /** Plural name as the RBI writes it in Direction titles, e.g. "Small Finance Banks". */
  name: string;
  /** Short label for chips. */
  short: string;
  group: EntityGroup;
  /** How the RBI names the entity inside a Direction title: "Reserve Bank of India (<name> – <subject>) Directions". */
  titleRe: RegExp;
  /** Words in a question that point to this entity. */
  askRe: RegExp;
  /** For NBFC types: searched together with the general NBFC Directions, since those apply too. */
  family?: 'NBFC';
}

export const ENTITIES: EntityInfo[] = [
  {
    code: 'CB',
    name: 'Commercial Banks',
    short: 'Commercial banks',
    group: 'Banks',
    titleRe: /^(?:scheduled\s+)?commercial banks?/i,
    askRe: /\b(?:(?:scheduled\s+)?commercial banks?|SCBs?|public sector banks?|private (?:sector )?banks?|foreign banks?|PSBs?)\b/i,
  },
  {
    code: 'SFB',
    name: 'Small Finance Banks',
    short: 'Small finance banks',
    group: 'Banks',
    titleRe: /^small finance banks?/i,
    askRe: /\b(?:small finance banks?|SFBs?)\b/i,
  },
  {
    code: 'PB',
    name: 'Payments Banks',
    short: 'Payments banks',
    group: 'Banks',
    titleRe: /^payments? banks?/i,
    askRe: /\bpayments? banks?\b/i,
  },
  {
    code: 'LAB',
    name: 'Local Area Banks',
    short: 'Local area banks',
    group: 'Banks',
    titleRe: /^local area banks?/i,
    askRe: /\b(?:local area banks?|LABs?)\b/i,
  },
  {
    code: 'RRB',
    name: 'Regional Rural Banks',
    short: 'Regional rural banks',
    group: 'Banks',
    titleRe: /^regional rural banks?/i,
    askRe: /\b(?:regional rural banks?|RRBs?)\b/i,
  },
  {
    code: 'UCB',
    name: 'Urban Co-operative Banks',
    short: 'Urban co-op banks',
    group: 'Co-operative banks',
    titleRe: /^(?:primary\s+)?urban co-?operative banks?/i,
    askRe: /\b(?:urban co-?operative banks?|UCBs?|urban co-?op(?:erative)? banks?)\b/i,
  },
  {
    code: 'RCB',
    name: 'Rural Co-operative Banks',
    short: 'Rural co-op banks',
    group: 'Co-operative banks',
    titleRe: /^(?:rural co-?operative banks?|state co-?operative banks?|central co-?operative banks?|state and central co-?operative banks?)/i,
    askRe: /\b(?:rural co-?operative banks?|state co-?operative banks?|(?:district )?central co-?operative banks?|StCBs?|DCCBs?|RCBs?)\b/i,
  },
  {
    code: 'NBFC',
    name: 'Non-Banking Financial Companies',
    short: 'NBFCs',
    group: 'NBFCs',
    titleRe: /^non[-\s]?banking financial compan(?:y|ies)/i,
    askRe: /\b(?:NBFC(?:s|-\w+)?|non[-\s]?banking financial compan(?:y|ies)|microfinance institutions?|NBFC-MFIs?|MFIs?|peer[-\s]to[-\s]peer|P2P lending|account aggregators?)\b/i,
    family: 'NBFC',
  },
  {
    code: 'HFC',
    name: 'Housing Finance Companies',
    short: 'Housing finance cos',
    group: 'NBFCs',
    titleRe: /^housing finance compan(?:y|ies)/i,
    askRe: /\b(?:housing finance compan(?:y|ies)|HFCs?)\b/i,
    family: 'NBFC',
  },
  {
    code: 'CIC',
    name: 'Core Investment Companies',
    short: 'Core investment cos',
    group: 'NBFCs',
    titleRe: /^core investment compan(?:y|ies)/i,
    askRe: /\b(?:core investment compan(?:y|ies)|CICs?)\b/i,
    family: 'NBFC',
  },
  {
    code: 'MGC',
    name: 'Mortgage Guarantee Companies',
    short: 'Mortgage guarantee cos',
    group: 'NBFCs',
    titleRe: /^mortgage guarantee compan(?:y|ies)/i,
    askRe: /\b(?:mortgage guarantee compan(?:y|ies)|MGCs?)\b/i,
    family: 'NBFC',
  },
  {
    code: 'SPD',
    name: 'Standalone Primary Dealers',
    short: 'Primary dealers',
    group: 'NBFCs',
    titleRe: /^standalone primary dealers?/i,
    askRe: /\b(?:(?:standalone )?primary dealers?|SPDs?)\b/i,
    family: 'NBFC',
  },
  {
    code: 'NOFHC',
    name: 'Non-Operative Financial Holding Companies',
    short: 'NOFHCs',
    group: 'NBFCs',
    titleRe: /^non[-\s]?operative financial holding compan(?:y|ies)/i,
    askRe: /\b(?:non[-\s]?operative financial holding compan(?:y|ies)|NOFHCs?)\b/i,
    family: 'NBFC',
  },
  {
    code: 'AIFI',
    name: 'All India Financial Institutions',
    short: 'All-India FIs',
    group: 'Other institutions',
    titleRe: /^all[-\s]india financial institutions?/i,
    askRe: /\b(?:all[-\s]india financial institutions?|AIFIs?|NABARD|SIDBI|EXIM Bank|NHB|NaBFID)\b/i,
  },
  {
    code: 'ARC',
    name: 'Asset Reconstruction Companies',
    short: 'Asset reconstruction cos',
    group: 'Other institutions',
    titleRe: /^asset reconstruction compan(?:y|ies)/i,
    askRe: /\b(?:asset reconstruction compan(?:y|ies)|ARCs?)\b/i,
  },
  {
    code: 'CICO',
    name: 'Credit Information Companies',
    short: 'Credit bureaus',
    group: 'Other institutions',
    titleRe: /^credit information compan(?:y|ies)/i,
    askRe: /\b(?:credit information compan(?:y|ies)|credit bureaus?|CICOs?)\b/i,
  },
];

const BY_CODE = new Map(ENTITIES.map((e) => [e.code, e]));
const NBFC_FAMILY = ENTITIES.filter((e) => e.family === 'NBFC').map((e) => e.code);

export function entityInfo(code: string): EntityInfo | undefined {
  return BY_CODE.get(code);
}

export function entityName(code: string): string {
  return BY_CODE.get(code)?.name ?? code;
}

export function entityShort(code: string): string {
  return BY_CODE.get(code)?.short ?? code;
}

/** The entity a Direction title is written for, from the name inside "Reserve Bank of India (<name> – ...)". */
export function entityFromTitleHead(head: string): string | null {
  for (const e of ENTITIES) if (e.titleRe.test(head.trim())) return e.code;
  return null;
}

/**
 * The kinds of entity a question names, most specific first. A bare "bank" counts as commercial banks only when
 * no other kind of bank is named; anything NBFC-like (MFI, P2P, AA) is the NBFC group.
 */
export function detectEntities(text: string): string[] {
  const found = ENTITIES.filter((e) => e.askRe.test(text)).map((e) => e.code);
  // "Core investment company" also matches nothing else; "NBFC-HFC" style mentions are handled by HFC's own pattern.
  if (!found.some((c) => ['CB', 'SFB', 'PB', 'LAB', 'RRB', 'UCB', 'RCB'].includes(c))) {
    // Phrases with "bank" in them that are not about a bank as the regulated entity.
    const rest = text.replace(
      /\b(?:reserve bank(?: of india)?|bank (?:accounts?|guarantees?|rate|holidays?|statements?|transfers?|details)|banking ombudsman|banking regulation act|net ?banking)\b/gi,
      ' ',
    );
    // "co-operative bank" without urban or rural could be either.
    if (/\bco-?op(?:erative)?\.?\s+banks?\b/i.test(rest)) found.push('UCB', 'RCB');
    else if (/\bbanks?\b/i.test(rest)) found.push('CB');
  }
  return Array.from(new Set(found));
}

/** The entity codes to search for a set of detected entities (an NBFC type also searches the general NBFC Directions). */
export function searchCodes(codes: string[]): string[] {
  const out = new Set<string>();
  for (const c of codes) {
    out.add(c);
    if (BY_CODE.get(c)?.family === 'NBFC') {
      // A specific NBFC type: its own Direction plus the general NBFC ones. "NBFC" itself: the whole family,
      // which is what RegLens searched before it covered other entities.
      out.add('NBFC');
      if (c === 'NBFC') NBFC_FAMILY.forEach((x) => out.add(x));
    }
  }
  return Array.from(out);
}

/**
 * One sentence for AI prompts on which Directions apply to an entity. NBFC types (HFCs, CICs ...) also follow the
 * general NBFC Directions: the HFC Directions, for example, list in paragraph 5 the NBFC Directions that apply to HFCs
 * (KYC, Credit Information Reporting, Responsible Business Conduct and others).
 */
export function applicabilityNote(code: string): string {
  const info = BY_CODE.get(code);
  if (!info) return '';
  if (info.family === 'NBFC' && code !== 'NBFC') {
    return `Directions written for ${info.name} apply to it, and so do the general Directions for Non-Banking Financial Companies, which its own Directions make applicable to it (for example Know Your Customer, Credit Information Reporting, Responsible Business Conduct). Use excerpts from both. Where the two differ on the same point, the ${info.name} Direction prevails.`;
  }
  return `Use the excerpts written for ${info.name}.`;
}

/** "for Small Finance Banks" / "for NBFCs" in readable Direction titles. */
export function titleSuffixFor(code: string): string {
  return BY_CODE.get(code)?.family === 'NBFC' || !BY_CODE.has(code) ? `${code}s` : entityName(code);
}

/** The entity a readable Direction title ("RBI KYC Directions for Small Finance Banks (updated ...)") is for. */
export function entityOfReadableTitle(title: string): string | null {
  const m = title.replace(/\(.*?\)/g, ' ').match(/\bdirections?\s+for\s+(.+?)\s*$/i);
  if (!m) return null;
  const tail = m[1].trim();
  const code = tail.match(/^([A-Z]+)s$/)?.[1];
  if (code && BY_CODE.has(code)) return code;
  for (const e of ENTITIES) if (e.name.toLowerCase() === tail.toLowerCase() || e.titleRe.test(tail)) return e.code;
  return null;
}
