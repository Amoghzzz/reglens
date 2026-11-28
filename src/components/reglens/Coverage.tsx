'use client';

import { useEffect } from 'react';
import s from './reglens.module.css';
import { formatDate } from './format';
import { useDirections } from './tools';
import { ENTITIES } from '../../lib/entities';
import { CloseIcon } from './icons';
import UpdateCheck from './UpdateCheck';

/** The Directions RegLens searches, grouped by kind of entity, with the kinds not indexed yet and the RBI check. */
export function CoverageList() {
  const { directions } = useDirections();
  const today = new Date().toISOString().slice(0, 10);
  const groups = ENTITIES.map((e) => ({ entity: e, items: directions.filter((d) => d.entity === e.code) })).filter((g) => g.items.length);
  const missing = ENTITIES.filter((e) => directions.length && !directions.some((d) => d.entity === e.code));
  return (
    <div className={s.coverageBody}>
      {groups.map(({ entity, items }) => (
        <div key={entity.code}>
          <h2 className={s.coverageGroup}>
            {entity.name} ({items.length})
          </h2>
          <ul className={s.coverageList}>
            {items.map((d) => (
              <li key={d.document} className={s.coverageItem}>
                <span>{d.shortTitle.replace(/\s+for\s+.*$/i, '')}</span>
                <span className={s.coverageDate}>{d.date > today ? `Takes effect ${formatDate(d.date)}` : formatDate(d.date)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {missing.length > 0 && (
        <p className={s.updatesNote}>Not indexed yet: {missing.map((e) => e.name).join(', ')}. These are being added.</p>
      )}
      <UpdateCheck />
    </div>
  );
}

/** A panel over the page with the coverage list, opened from the top bar. */
export function CoverageDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className={s.dialogScrim} onClick={onClose}>
      <div className={s.dialog} role="dialog" aria-modal="true" aria-labelledby="coverage-title" onClick={(e) => e.stopPropagation()}>
        <div className={s.dialogHead}>
          <h2 id="coverage-title" className={s.pcCardTitle}>
            What RegLens covers
          </h2>
          <button type="button" className={s.iconAction} onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <p className={s.uploadNote}>
          The RBI Master Directions RegLens searches, by kind of regulated entity, with the version date of each. A weekly job
          checks the RBI site for newer versions.
        </p>
        <CoverageList />
      </div>
    </div>
  );
}
