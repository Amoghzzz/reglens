'use client';

import { useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import s from './reglens.module.css';
import { EXAMPLES, TOPICS } from './directions';
import { cx, formatDate } from './format';
import { useDirections } from './tools';
import { ENTITIES } from '../../lib/entities';
import { ArrowIcon, BookIcon, ChevronIcon, SealIcon, ShieldIcon } from './icons';
import { CoverageList } from './Coverage';

interface Props {
  onSwitchToPolicy: () => void;
  input: string;
  setInput: (v: string) => void;
  onAsk: (q: string) => void;
  busy: boolean;
}

export default function EmptyState({ onSwitchToPolicy, input, setInput, onAsk, busy }: Props) {
  const [showCoverage, setShowCoverage] = useState(false);
  // The live list from the search index, so Directions added by the RBI sync show up here too.
  const { directions } = useDirections();
  // Group the Directions by kind of entity, in the order of ENTITIES (banks, co-operative banks, NBFCs, others).
  const groups = ENTITIES.map((e) => ({ entity: e, items: directions.filter((d) => d.entity === e.code) })).filter(
    (g) => g.items.length,
  );
  // Some Directions are issued ahead of the date they take effect (for example 1 Apr 2027). "Updated to" uses the
  // latest date that has already passed, and those Directions are marked as upcoming in the list.
  const today = new Date().toISOString().slice(0, 10);
  const latest = directions.reduce((m, d) => (d.date <= today && d.date > m ? d.date : m), '');
  const upcoming = directions.filter((d) => d.date > today).length;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onAsk(input);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onAsk(input);
    }
  };

  return (
    <div className={s.hero}>
      <div className={s.heroInner}>
        <p className={s.heroEyebrow}>Ask the rules · for banks, NBFCs and co-operative banks</p>
        <h1 className={s.heroTitle}>Ask anything about RBI rules</h1>
        <p className={s.heroLede}>
          Plain-English answers from the RBI&apos;s Master Directions for banks, NBFCs, co-operative banks and other
          regulated entities, with every claim linked to the exact paragraph it came from.
        </p>
        <button type="button" className={s.heroSwitch} onClick={onSwitchToPolicy}>
          Reviewing a whole product journey? Use Policy check →
        </button>

        <form className={s.searchBox} onSubmit={submit}>
          <label htmlFor="hero-question" className={s.srOnly}>
            Your question
          </label>
          <textarea
            id="hero-question"
            className={s.searchInput}
            rows={2}
            maxLength={500}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="When does a loan become an NPA?"
            autoFocus
          />
          <div className={s.searchBar}>
            <span className={s.searchHint}>Press Enter to ask</span>
            <button type="submit" className={s.sendButton} disabled={busy || !input.trim()} aria-label="Ask">
              <ArrowIcon />
            </button>
          </div>
        </form>

        <div className={s.topics} aria-label="Popular topics">
          {TOPICS.map((t) => (
            <button key={t.label} type="button" className={s.topic} onClick={() => onAsk(t.question)} disabled={busy}>
              {t.label}
            </button>
          ))}
        </div>

        <div className={s.examplesGrid}>
          {EXAMPLES.map((ex, i) => (
            <button key={ex} type="button" className={s.exampleCard} onClick={() => onAsk(ex)} disabled={busy}>
              <span className={s.exampleText}>{ex}</span>
              {i === EXAMPLES.length - 1 && <span className={s.exampleTag}>Not covered: see how it says so</span>}
            </button>
          ))}
        </div>

        <ul className={s.trust}>
          <li>
            <BookIcon className={s.trustIcon} />
            Answers only from official RBI text
          </li>
          <li>
            <SealIcon className={s.trustIcon} />
            Every citation checked before you see it
          </li>
          <li>
            <ShieldIcon className={s.trustIcon} />
            Says so when the answer isn&apos;t there
          </li>
        </ul>

        <section className={s.coverage}>
          <button
            type="button"
            className={s.coverageToggle}
            onClick={() => setShowCoverage((v) => !v)}
            aria-expanded={showCoverage}
          >
            <span>
              <strong>{directions.length ? `${directions.length} Master Directions` : 'RBI Master Directions'}</strong>
              {groups.length ? ` for ${groups.length} kind${groups.length === 1 ? '' : 's'} of regulated entity` : ''}
              {latest ? `, newest version ${formatDate(latest)}` : ''}
              {upcoming ? ` (${upcoming} upcoming)` : ''}
            </span>
            <span className={s.coverageAction}>
              {showCoverage ? 'Hide list' : 'See all'}
              <ChevronIcon className={cx(s.coverageChevron, showCoverage && s.coverageChevronOpen)} />
            </span>
          </button>
          {showCoverage && <CoverageList />}
        </section>

        <p className={s.heroNote}>
          Questions are sent to Google&apos;s Gemini AI to answer, and each question and answer is listed in the public{' '}
          <Link href="/audit">audit log</Link>, so don&apos;t include confidential details. Information only, not legal
          advice.
        </p>
      </div>
    </div>
  );
}
