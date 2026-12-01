/**
 * Drawings the chemist saved as pictures. They are kept in this browser's local storage, so they survive a
 * reload and can be opened in the editor again. They are not shared with other people and not stored on the
 * server: a saved drawing is a convenience for the person who made it, and clearing site data removes it.
 *
 * Only browser APIs are touched inside functions, so importing this module on the server is safe.
 */

export interface SavedDrawing {
  id: string;
  /** Canonical SMILES of the molecule: the thumbnail is drawn from it, and Use structure applies it. */
  smiles: string;
  /** Ketcher's KET for the drawing, so editing it again keeps every atom, bond and stereo mark as drawn. */
  ket: string;
  savedAt: string;
}

const KEY = 'astra.savedDrawings';
const CHANGED = 'astra:saved-drawings-changed';
/** A short list, not a library: the oldest drawings drop off past this count. */
const LIMIT = 24;

function isSavedDrawing(value: unknown): value is SavedDrawing {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === 'string' && typeof v.smiles === 'string' && typeof v.ket === 'string' && typeof v.savedAt === 'string';
}

/** The raw stored text. A string compares equal while nothing changes, so useSyncExternalStore does not loop. */
export function savedDrawingsSnapshot(): string {
  try {
    return window.localStorage.getItem(KEY) ?? '[]';
  } catch {
    // Storage is blocked (some private-browsing modes): the list is simply empty.
    return '[]';
  }
}

/** The stored drawings, newest first. Anything that is not a saved drawing is ignored. */
export function parseSavedDrawings(raw: string): SavedDrawing[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isSavedDrawing) : [];
  } catch {
    return [];
  }
}

function write(drawings: SavedDrawing[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(drawings));
    window.dispatchEvent(new Event(CHANGED));
    return true;
  } catch {
    // The browser's storage is full, or blocked.
    return false;
  }
}

/**
 * Adds a drawing at the top of the list. The same molecule saved again replaces its earlier entry, so the
 * list never shows one structure twice. Returns false when the browser would not keep it.
 */
export function addSavedDrawing(drawing: { smiles: string; ket: string }): boolean {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const kept = parseSavedDrawings(savedDrawingsSnapshot()).filter((existing) => existing.smiles !== drawing.smiles);
  return write([{ id, savedAt: new Date().toISOString(), ...drawing }, ...kept].slice(0, LIMIT));
}

export function removeSavedDrawing(id: string): void {
  write(parseSavedDrawings(savedDrawingsSnapshot()).filter((existing) => existing.id !== id));
}

/** Calls `onChange` when this tab changes the list, or another tab does. Returns the unsubscribe function. */
export function subscribeSavedDrawings(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener('storage', onChange);
  };
}
