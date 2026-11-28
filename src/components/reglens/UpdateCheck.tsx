'use client';

import { useEffect, useState } from 'react';
import s from './reglens.module.css';
import type { UpdateReport } from '../../lib/updates';
import { Spinner } from './tools';

function niceDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function niceTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** "Is this still current?": compares the indexed Directions with the RBI website, on request. */
export default function UpdateCheck() {
  const [report, setReport] = useState<UpdateReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showNew, setShowNew] = useState(false);

  useEffect(() => {
    fetch('/api/updates')
      .then((r) => r.json())
      .then((j) => j.report && setReport(j.report))
      .catch(() => {});
  }, []);

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/updates?${report ? 'refresh' : 'check'}=1`);
      const j = await res.json();
      if (j.report) setReport(j.report);
      if (!j.report?.ok || j.report?.error) setError(j.report?.error || 'Could not check the RBI site.');
    } catch {
      setError('Could not check the RBI site.');
    } finally {
      setBusy(false);
    }
  };

  const newer = report?.rows.filter((r) => r.state === 'newer') ?? [];
  const check = report?.rows.filter((r) => r.state === 'check') ?? [];
  const missing = report?.rows.filter((r) => r.state === 'missing') ?? [];
  const current = report?.rows.filter((r) => r.state === 'current').length ?? 0;
  const extra = report?.notIndexed ?? [];

  return (
    <div className={s.updates}>
      <div className={s.updatesHead}>
        <div>
          <p className={s.updatesTitle}>Is this up to date with the RBI site?</p>
          <p className={s.updatesText}>
            {report?.ok
              ? newer.length
                ? `${newer.length} of ${report.rows.length} Directions have a newer version on the RBI site, so answers from them may be out of date.`
                : check.length
                  ? `${current} of ${report.rows.length} Directions are the same version as on the RBI site. For ${check.length} more, the RBI site shows a later date; the text may have changed.`
                  : `All ${current} Directions are the same version as on the RBI site.`
              : 'RegLens checks the RBI\u2019s Master Directions page every week. You can also check it now.'}
            {report?.ok && <span className={s.updatesWhen}> Checked {niceTime(report.checkedAt)}.</span>}
          </p>
        </div>
        <button type="button" className={s.actionButton} onClick={() => void run()} disabled={busy}>
          {busy ? <Spinner /> : null}
          {busy ? 'Checking the RBI site…' : report?.ok ? 'Check again' : 'Check now'}
        </button>
      </div>

      {error && <p className={s.toolError}>{error}</p>}

      {newer.length > 0 && (
        <ul className={s.updatesList}>
          {newer.map((r) => (
            <li key={r.document} className={s.updatesItem}>
              <span className={s.updatesBadgeNew}>Newer version</span>
              <span className={s.updatesName}>{r.shortTitle}</span>
              <span className={s.updatesDates}>
                RBI:{' '}
                <a href={r.rbi!.url} target="_blank" rel="noreferrer">
                  {niceDate(r.rbi!.date)}
                </a>{' '}
                · RegLens: {niceDate(r.indexedDate)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {check.length > 0 && (
        <ul className={s.updatesList}>
          {check.map((r) => (
            <li key={r.document} className={s.updatesItem}>
              <span className={s.updatesBadgeCheck}>May have changed</span>
              <span className={s.updatesName}>{r.shortTitle}</span>
              <span className={s.updatesDates}>
                RBI site:{' '}
                <a href={r.rbi!.url} target="_blank" rel="noreferrer">
                  {niceDate(r.rbi!.date)}
                </a>{' '}
                · RegLens: {niceDate(r.indexedDate)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {missing.length > 0 && report?.ok && (
        <p className={s.updatesNote}>
          Could not find {missing.map((m) => m.shortTitle).join(', ')} on the RBI page. It may have been renamed or withdrawn;
          check it by hand.
        </p>
      )}

      {extra.length > 0 && (
        <div className={s.updatesNote}>
          <button type="button" className={s.linkButton} onClick={() => setShowNew((v) => !v)}>
            {showNew ? 'Hide' : 'Show'} {extra.length} Direction{extra.length === 1 ? '' : 's'} on the RBI site that RegLens
            does not cover
          </button>
          {showNew && (
            <ul className={s.updatesList}>
              {extra.map((e) => (
                <li key={e.id} className={s.updatesItem}>
                  <a className={s.updatesName} href={e.url} target="_blank" rel="noreferrer">
                    {e.subject || e.title}
                  </a>
                  <span className={s.updatesDates}>{niceDate(e.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
