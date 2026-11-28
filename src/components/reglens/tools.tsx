'use client';

import { useCallback, useEffect, useState } from 'react';
import s from './reglens.module.css';
import type { ChunkView, PanelState } from './types';
import { formatDate } from './format';

/* Shared pieces for the start screen, the policy check and the audit and quality pages. */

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

export function useDirections() {
  const [directions, setDirections] = useState<DirectionInfo[]>([]);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      const res = await fetch('/api/directions');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load the Directions.');
      setDirections(data.directions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the Directions.');
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { directions, error, reload };
}

/** Opens a source paragraph in the side panel. */
export function openSource(onOpen: (p: PanelState) => void, chunks: Record<string, ChunkView>, chunkId: string, para?: string) {
  const chunk = chunks[chunkId];
  if (!chunk) return;
  onOpen({ result: { rank: 0, score: 0, vectorScore: 0, bm25Score: 0, chunk }, paragraph: para || undefined });
}

export function versionText(date: string) {
  return date ? `Updated ${formatDate(date)}` : '';
}

/** Downloads rows as a CSV file (opens in Excel or Google Sheets). */
export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const escCell = (v: string | number) => {
    const str = String(v ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const csv = [header, ...rows].map((r) => r.map(escCell).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function Spinner() {
  return <span className={s.spinnerDark} aria-hidden="true" />;
}
