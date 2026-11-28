/**
 * Display tidying for titles. Direction titles are built from file names ("Acquisition And Holding Of Shares"), so
 * small words are lowercased; a Direction dated in the future says when it takes effect instead of "updated".
 * Titles the AI writes for a journey and its steps are put in sentence case to match the rest of the interface.
 */

const SMALL = new Set(['and', 'of', 'on', 'or', 'the', 'in', 'for', 'to', 'with', 'by', 'a', 'an', 'at', 'from']);
const MONTHS: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

export function tidyDirectionTitle(title: string): string {
  const words = title.split(' ');
  const out = words.map((w, i) => (i > 0 && SMALL.has(w.toLowerCase()) && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join(' ');
  return out.replace(/\(updated (\d{1,2}) ([A-Z][a-z]{2}) (\d{4})\)/, (m, d, mon, y) => {
    const when = Date.UTC(Number(y), MONTHS[mon] ?? 0, Number(d));
    return when > Date.now() ? `(takes effect ${d} ${mon} ${y})` : m;
  });
}

// Words that stay capitalised in sentence case: names and terms people always write with a capital.
const KEEP = new Set(['Aadhaar', 'India', 'Indian', 'Reserve', 'Bank', 'Key', 'Fact', 'Statement', 'Master', 'Direction', 'Directions']);

export function sentenceCase(text: string): string {
  return text
    .split(' ')
    .map((w, i) => {
      if (i === 0 || KEEP.has(w)) return w;
      return /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w;
    })
    .join(' ');
}
