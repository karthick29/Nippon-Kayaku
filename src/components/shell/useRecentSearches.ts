'use client';

import { useCallback, useEffect, useState } from 'react';

const KEY = 'astra.recent-searches';
const MAX = 8;

/**
 * The stored list, with anything that is not a string dropped. A corrupt value, or one written by
 * another script on the origin, reads as an empty list rather than reaching the UI.
 */
function readStored(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string').slice(0, MAX) : [];
  } catch {
    /* unavailable or unparseable — start empty */
    return [];
  }
}

/**
 * Recent searches, persisted per browser. Kept client-side deliberately:
 * a user's half-typed queries are not something the platform needs to
 * store server-side, and localStorage keeps the palette instant.
 */
export function useRecentSearches() {
  const [recents, setRecents] = useState<string[]>([]);

  useEffect(() => {
    setRecents(readStored());
  }, []);

  const persist = useCallback((next: string[]) => {
    setRecents(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const addRecent = useCallback(
    (term: string) => {
      const clean = term.trim();
      if (clean.length < 2) return;
      setRecents((current) => {
        const next = [clean, ...current.filter((t) => t.toLowerCase() !== clean.toLowerCase())].slice(0, MAX);
        try {
          localStorage.setItem(KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

  const clearRecents = useCallback(() => persist([]), [persist]);

  return { recents, addRecent, clearRecents };
}
