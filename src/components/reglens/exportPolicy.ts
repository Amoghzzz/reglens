import type { PolicyResponse } from './PolicyCheckView';
import { formatDate } from './format';
import { sentenceCase } from '../../lib/titles';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Opens a print-ready report of a policy check and starts the browser's Print / Save as PDF dialog. */
export function printPolicyReport(r: PolicyResponse): boolean {
  const date = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const steps = r.steps
    .map((st) => {
      const findings = st.findings
        .map(
          (f) => `<li class="${f.status}"><span class="tag">${f.status === 'gap' ? 'Gap' : 'Open question'}</span>
<p><strong>${esc(f.issue)}</strong></p>
<p>RBI requirement: ${esc(f.requirement)}</p>
${f.fix ? `<p class="fix">What to do: ${esc(f.fix)}</p>` : ''}
${f.quote ? `<blockquote>${esc(f.quote)}</blockquote>` : ''}
<p class="src">${esc(f.title)}, paragraph ${esc(f.para)}${f.verified ? '' : ' <span class="warn">(paragraph number unconfirmed; check the source)</span>'}</p></li>`,
        )
        .join('');
      const meets = st.meets.length
        ? `<p class="meets">Meets, as described: ${st.meets.map((m) => `${esc(m.requirement)} (${esc(m.title.replace(/\s*\(.*\)$/, ''))}, para ${esc(m.para)})`).join('; ')}</p>`
        : '';
      return `<section><h2>${st.id}. ${esc(sentenceCase(st.title))}</h2><p class="summary">${esc(st.summary)}</p>${
        findings ? `<ul class="findings">${findings}</ul>` : '<p class="none">No gaps or open questions found for this step.</p>'
      }${meets}</section>`;
    })
    .join('\n');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>RegLens policy check: ${esc(sentenceCase(r.product || 'journey'))}</title>
<style>
  @page { margin: 16mm 14mm; }
  body { font: 10.5pt/1.5 system-ui, sans-serif; color: #142033; max-width: 760px; margin: 24px auto; padding: 0 16px; }
  header { border-bottom: 2px solid #0e7c66; padding-bottom: 10px; margin-bottom: 14px; }
  .brand { font-weight: 700; color: #0a5c4c; font-size: 9.5pt; } .meta { color: #6b7685; font-size: 9pt; }
  h1 { font-size: 16pt; margin: 8px 0 4px; } h2 { font-size: 11.5pt; margin: 18px 0 4px; color: #0a5c4c; }
  .counts { background: #f4f6f8; padding: 8px 12px; border-radius: 6px; }
  .summary { color: #3c4756; margin: 0 0 6px; }
  ul.findings { list-style: none; padding: 0; margin: 0; }
  ul.findings li { border-left: 4px solid #d97706; padding: 4px 10px; margin: 0 0 10px; break-inside: avoid; }
  ul.findings li.gap { border-left-color: #c2410c; }
  .tag { font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: #6b7685; }
  li.gap .tag { color: #c2410c; }
  p { margin: 2px 0; } .fix { color: #0a5c4c; } .src { font-size: 9pt; color: #6b7685; } .warn { color: #b45309; }
  blockquote { margin: 4px 0; padding: 3px 8px; background: #fffbea; border-left: 3px solid #f5d46b; font-style: italic; }
  .meets, .none { font-size: 9pt; color: #6b7685; }
  footer { margin-top: 20px; border-top: 1px solid #ddd; padding-top: 8px; font-size: 8.5pt; color: #6b7685; }
</style></head><body>
<header><div class="brand">RegLens · Policy check against RBI Master Directions</div>
<div class="meta">Prepared ${esc(date)}${r.entityName ? ` · Directions for ${esc(r.entityName)}` : ''}</div>
<h1>${esc(sentenceCase(r.product || 'Product journey'))}</h1></header>
<p class="counts"><strong>${r.counts.gaps}</strong> gaps and <strong>${r.counts.unclear}</strong> open questions across ${r.steps.length} steps, checked against ${r.directions.length} Directions.</p>
${steps}
${r.injection?.length ? `<h2>Instructions ignored</h2><p>These lines in the description read like instructions to the checker, so they were not followed or counted as evidence: ${r.injection.map((l) => `&ldquo;${esc(l)}&rdquo;`).join('; ')}.</p>` : ''}
${r.notChecked.length ? `<h2>Not checked</h2><p>The flow touches these topics, but the Directions read did not cover them: ${r.notChecked.map(esc).join('; ')}.</p>` : ''}
<h2>Directions read</h2><p class="src">${r.directions.map((d) => `${esc(d.title.replace(/\s*\(.*\)$/, ''))} (version ${esc(formatDate(d.date))})`).join('; ')}</p>
<footer>AI-assisted first review by RegLens. Each point cites the paragraph it relies on, checked against the RBI text. Finding no gaps is not confirmation of compliance: it covers only the Directions read, as far as the description shows. Information only, not legal advice.</footer>
<script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}
