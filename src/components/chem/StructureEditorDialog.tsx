'use client';

import * as RDialog from '@radix-ui/react-dialog';
import type { Ketcher } from 'ketcher-core';
import { Download, FileUp, PenTool, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { NameLookupResult } from '@/app/api/structure/lookup/route';
import type { ReactionReading } from '@/app/api/structure/reaction/route';
import { Button, Chip, IconButton, TextField } from '@/components/vbds';
import { fileHoldsReaction, inspectDrawing, joinPhrases, molfileRecordCount, startReadAs, type DrawingReport } from '@/lib/drawing';
import { MAX_STRUCTURE_LENGTH } from '@/lib/validation';
import type { StructureAnalysis, StructureProperties } from '@/server/chem/rdkit';
import { Formula } from './Formula';
import { downloadPicture } from './StructureExport';
import { addSavedDrawing } from './saved-drawings';

/* ════════════════════════════════════════════════════════════════════
   Structure editor dialog — draw a molecule, get SMILES back.

   Ketcher is `import()`ed on first open; pages that never open it never
   download it. It is mounted once and re-attached on every open (see
   KetcherCanvas), so each open starts from a reset canvas.

   Rules this dialog keeps:
   · "Use structure" is disabled until the editor has finished initialising
     AND loading the starting structure — applying earlier would return an
     empty drawing and silently clear the field.
   · "Changed" means the drawing's content differs from what was loaded
     (`inspectDrawing(...).fingerprint`) — never Ketcher's undo position,
     which returns to its starting value after undo-then-draw.
   · Nothing is thrown away silently. Escape, Cancel and ✕ ask first when the
     drawing has changed; opening a file or a match asks before it replaces a
     drawing that is on the canvas.
   · Applying an unchanged drawing returns the original string exactly, so
     opening and closing the editor can never alter a stored structure.
   · What is returned means what was drawn. Ketcher writes *something* for
     any drawing (an atom list becomes `*`), so the drawing is inspected
     first: query features go out as SMARTS where a query is wanted and are
     refused where a molecule is stored. The server then confirms RDKit can
     read the result while the drawing is still open to fix.
   · A query pattern is opened as its text, which Ketcher reads itself: a
     molfile from RDKit would drop atom properties such as `;a`.
   · The dialog does not close on an outside click: Ketcher's own popups can
     render outside this element.
   · The analysis strip follows the drawing (formula, masses, cLogP, TPSA…),
     calculated by RDKit on the server like every other number in ASTRA. It
     is advisory: it never blocks or changes what "Use structure" returns.
     A structure with no fixed formula shows the server's note and no numbers.
   · A structure file dropped on the dialog (or picked with "Open file") is
     loaded as an ordinary edit — undoable, and counted as a change. So is a
     structure found by name or CAS number. A reaction file is refused in
     molecule mode, and a file of several structures is refused rather than
     opened in part: Ketcher would keep the first and drop the rest.
   · With `onApplyReaction` the dialog draws a reaction instead: the arrow
     and "+" tools appear, and what comes back is the reaction read into
     route inputs by the server — never a string the caller has to parse.
   ════════════════════════════════════════════════════════════════════ */

type Phase = 'loading' | 'ready' | 'failed';
type EditorModule = typeof import('./KetcherCanvas');

interface Notice {
  tone: 'error' | 'info';
  text: string;
  /** A lookup's message: editing the query clears it. */
  fromLookup?: boolean;
  /** The drawing the message describes (its fingerprint): a change to the drawing clears it. */
  drawing?: string;
}

/** One open of the editor, once the starting structure is on the canvas. */
interface Session {
  ketcher: Ketcher;
  mod: EditorModule;
  /** Fingerprint of the canvas right after loading. */
  baseline: string;
  /** The string to hand back if nothing changes — null when the starting text never made it onto the canvas. */
  original: string | null;
}

/** Something that will replace the drawing, waiting for the user to say so. */
type Pending = { kind: 'file'; file: File } | { kind: 'match'; name: string; molfile: string; from: string };

/** What putting something on the canvas came to. */
type Placement = { outcome: 'placed' | 'unchanged' | 'failed' | 'reaction'; report: DrawingReport };

/** Longest we wait for the editor (Indigo worker included) before offering a retry. */
const INIT_TIMEOUT_MS = 30_000;
/** Longest we wait for one of the structure endpoints. */
const REQUEST_TIMEOUT_MS = 15_000;

const CANCELLED = Symbol('cancelled');
const TIMED_OUT = Symbol('timed out');

const REACTION_REFUSAL = 'This drawing contains a reaction (arrows or “+” signs). ASTRA stores single molecules — remove them.';
const RXN_IN_ROUTE = 'This reaction file can’t be read here yet. Draw the reaction, or open a reaction SMILES file (.smi).';

const error = (text: string): Notice => ({ tone: 'error', text });
const short = (text: string, max = 60): string => (text.length > max ? `${text.slice(0, max)}…` : text);

/** What the analysis strip shows: the numbers, or one line saying why there are none. */
type Analysis = { kind: 'idle' } | { kind: 'note'; text: string } | { kind: 'values'; values: StructureProperties; stale: boolean };

/** Pause after the last edit before the drawing is analysed. */
const ANALYSIS_DELAY_MS = 350;
/** Formats Ketcher reads as text. Binary ChemDraw files (.cdx) are not text — see `readStructureFile`. */
const FILE_ACCEPT = '.mol,.sdf,.cdxml,.ket,.smi,.smiles,.inchi,.cml,.cdx';
const MAX_FILE_BYTES = 2 * 1024 * 1024;

/** A structure file as the string Ketcher loads: text as-is, binary CDX as base64. */
async function readStructureFile(file: File): Promise<string> {
  if (!/\.cdx$/i.test(file.name)) return file.text();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Rejects as soon as `signal` aborts, whatever `promise` is doing. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * Calls one of the /api/structure endpoints.
 *
 * A 422 is an answer — "not a structure" — and comes back as null. Anything else
 * that isn't a success (offline, timeout, 5xx, an expired session) throws: the
 * caller must not mistake "couldn't ask" for "the answer was no".
 */
async function askServer<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (response.status === 422) return null;
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    const body = (await response.json()) as { data?: T };
    if (!body.data) throw new Error('Malformed response');
    return body.data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** The message for a file that was placed, or refused. */
function fileNotice(name: string, placement: Placement): Notice {
  if (placement.outcome === 'placed') return { tone: 'info', text: `Opened “${name}”.`, drawing: placement.report.fingerprint };
  if (placement.outcome === 'reaction') return error(REACTION_REFUSAL);
  if (placement.outcome === 'failed') return error(`“${name}” couldn’t be opened as a structure.`);
  return error(
    `“${name}” didn’t change the canvas — it isn’t a structure file the editor can read, or it is already what’s drawn. MOL, SDF, CDXML, CDX, KET, SMILES and InChI files are supported.`,
  );
}

/** The message for a name or CAS match that was drawn, or was not. */
function matchNotice(match: Extract<Pending, { kind: 'match' }>, placement: Placement): Notice {
  if (placement.outcome === 'placed') return { tone: 'info', text: `Drew ${match.name} from ${match.from}.`, drawing: placement.report.fingerprint };
  if (placement.outcome === 'unchanged') return { tone: 'info', text: `${match.name} is already what’s drawn.` };
  return error(`${match.name} couldn’t be drawn: the editor rejected its structure.`);
}

export function StructureEditorDialog({
  open,
  onOpenChange,
  initialSmiles,
  initialKet,
  onApply,
  title = 'Draw a structure',
  allowQuery = false,
  onApplyReaction,
  reactionProductId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Loaded into the canvas on open, so an existing structure can be edited. */
  initialSmiles?: string;
  /** A saved drawing's KET (from Save picture): loaded instead of the SMILES, so it reopens exactly as drawn. */
  initialKet?: string;
  /** Receives the drawing as canonical SMILES (or SMARTS, when `allowQuery` and the drawing needs it). */
  onApply: (structure: string) => void;
  title?: string;
  /** Substructure search: write SMARTS when the drawing has query features SMILES can't express. */
  allowQuery?: boolean;
  /** Reaction mode: draw reactants → product; receives the reaction read into route inputs. `onApply` is not called. */
  onApplyReaction?: (reading: ReactionReading) => void;
  /** Reaction mode: the product the route makes, so the server can say whether the drawn product is it. */
  reactionProductId?: string;
}) {
  const reactionMode = Boolean(onApplyReaction);
  const reactionModeRef = useRef(reactionMode);
  reactionModeRef.current = reactionMode;
  /** The live canvas element. State, not a ref: Radix mounts the content a render after `open` flips. */
  const [canvasEl, setCanvasEl] = useState<HTMLDivElement | null>(null);
  /** The dialog's own element, for the listeners that must see events inside Ketcher's separate React root. */
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null);
  const moduleRef = useRef<EditorModule | null>(null);
  const sessionRef = useRef<Session | null>(null);
  /** Set when Escape was pressed while one of Ketcher's own popups was open — that Escape is the popup's. */
  const popupEscapeRef = useRef(false);
  /** A lookup, a file read or an apply is in flight; a second request must not start alongside it. */
  const busyRef = useRef(false);
  /** A close was asked for while something was in flight: it happens once that finishes. */
  const closeWhenIdleRef = useRef(false);
  const requestCloseRef = useRef<() => void>(() => undefined);
  /** The name lookup in flight, so a close can abandon it. */
  const lookupAbortRef = useRef<AbortController | null>(null);
  /** The element that had focus when the dialog opened; focus goes back there on close. */
  const openerRef = useRef<HTMLElement | null>(null);
  const lookupInputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  /** Focus goes back to Cancel once a prompt (discard, replace) has been answered. */
  const restoreCancelFocusRef = useRef(false);
  const startRef = useRef('');
  startRef.current = initialSmiles?.trim() ?? '';
  const ketRef = useRef<string | null>(null);
  ketRef.current = initialKet ?? null;
  const allowQueryRef = useRef(allowQuery);
  allowQueryRef.current = allowQuery;

  const [phase, setPhase] = useState<Phase>('loading');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [applying, setApplying] = useState(false);
  const [pictureBusy, setPictureBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [replacing, setReplacing] = useState<Pending | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [analysis, setAnalysis] = useState<Analysis>({ kind: 'idle' });
  const [dropping, setDropping] = useState(false);
  const [nameQuery, setNameQuery] = useState('');
  const [finding, setFinding] = useState(false);
  const [suggestions, setSuggestions] = useState<NameLookupResult['suggestions']>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  /** Ketcher reported an error since this was last cleared — it reports a bad file here rather than throwing. */
  const editorErrorRef = useRef(false);

  // Each open starts from scratch. Runs the moment `open` flips — the load below waits for the
  // canvas element, which Radix mounts a render later, and until then nothing may look ready.
  useEffect(() => {
    if (!open) return;
    // Still the opener's focus here: Radix mounts the content a render later.
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sessionRef.current = null;
    busyRef.current = false;
    closeWhenIdleRef.current = false;
    setPhase('loading');
    setNotice(null);
    setConfirming(false);
    setReplacing(null);
    setApplying(false);
    setAnalysis({ kind: 'idle' });
    setDropping(false);
    setNameQuery('');
    setFinding(false);
    setSuggestions([]);
  }, [open]);

  useEffect(() => {
    if (!open || !canvasEl) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    sessionRef.current = null;
    setPhase('loading');
    setNotice(null);
    setConfirming(false);
    setReplacing(null);

    (async () => {
      /**
       * Which step a failure belongs to. It decides the message, and whether the editor is
       * rebuilt: only a broken editor is rebuilt; a server that didn't answer is retried as it is.
       */
      let step: 'init' | 'server' | 'load' = 'init';
      try {
        const initTimer = setTimeout(() => controller.abort(TIMED_OUT), INIT_TIMEOUT_MS);
        let mod: EditorModule;
        let ketcher: Ketcher;
        try {
          mod = moduleRef.current ??= await abortable(import('./KetcherCanvas'), signal);
          ketcher = await abortable(
            mod.attachEditor(
              canvasEl,
              (message) => {
                editorErrorRef.current = true;
                setNotice(error(message || 'The editor reported an error.'));
              },
              {
                reactions: reactionModeRef.current,
                onCrash: () => {
                  sessionRef.current = null;
                  setNotice(error('The structure editor stopped unexpectedly. Try again.'));
                  setPhase('failed');
                },
              },
            ),
            signal,
          );
        } finally {
          clearTimeout(initTimer);
        }

        const start = startRef.current;
        let content: string | null = null;
        let unreadable = false;
        const tooLong = start.length > MAX_STRUCTURE_LENGTH;
        if (tooLong) {
          unreadable = true;
        } else if (ketRef.current) {
          // A saved drawing: its KET keeps every atom, bond and stereo mark exactly as it was drawn.
          content = ketRef.current;
        } else if (start) {
          if (startReadAs(start, allowQueryRef.current) === 'smarts') {
            // A query pattern goes to Ketcher as written. A molfile from RDKit would drop atom
            // properties, and reading `[#6]~[#6]` as SMILES gives two radical carbons.
            content = start;
          } else {
            // Through the server as a molfile — see `molfileFor` for why not SMILES. A network failure
            // throws and ends in "Try again": quietly falling back to Ketcher's SMILES reader here would
            // bring back the invented E/Z geometry the molfile exists to avoid.
            step = 'server';
            const loaded = await askServer<{ molfile: string }>(`/api/structure/molfile?smiles=${encodeURIComponent(start)}`, signal);
            // Not a molecule RDKit can read. A search box may hold SMILES Ketcher can still read.
            content = loaded?.molfile ?? (allowQueryRef.current ? start : null);
          }
          unreadable = content === null;
        }

        step = 'load';
        let report: DrawingReport;
        try {
          await abortable(mod.loadStructure(ketcher, content), signal);
          report = inspectDrawing(await mod.readDrawing(ketcher));
          if (content && report.atomCount === 0) throw new Error('Nothing was loaded');
        } catch (cause) {
          if (signal.aborted) throw cause;
          unreadable = true;
          await mod.loadStructure(ketcher, null);
          report = inspectDrawing(await mod.readDrawing(ketcher));
        }
        if (signal.aborted) return;

        sessionRef.current = { ketcher, mod, baseline: report.fingerprint, original: start && !unreadable ? start : null };
        if (tooLong) {
          setNotice(error(`Structure queries must be ${MAX_STRUCTURE_LENGTH} characters or fewer. The canvas starts empty; Cancel keeps the text as it is.`));
        } else if (unreadable) {
          setNotice({
            tone: 'info',
            text: 'The current text couldn’t be opened as a structure, so the canvas starts empty. Cancel keeps the text as it is.',
          });
        }
        setPhase('ready');
      } catch {
        if (signal.reason === CANCELLED) return;
        if (step === 'init' || step === 'load') {
          // Start the next attempt from a clean editor — a half-initialised one never recovers.
          moduleRef.current?.discardEditor();
          setNotice(
            error(
              step === 'init'
                ? 'The structure editor didn’t load. Check your connection and try again.'
                : 'The structure editor couldn’t open the current structure. Try again.',
            ),
          );
        } else {
          setNotice(error('The current structure couldn’t be fetched from the server. Try again, or cancel to keep it as it is.'));
        }
        setPhase('failed');
      }
    })();

    return () => {
      controller.abort(CANCELLED);
      sessionRef.current = null;
      moduleRef.current?.detachEditor(canvasEl);
    };
  }, [open, attempt, canvasEl]);

  // Ketcher takes focus for its clipboard when it starts. Hand it back to the lookup field, where a
  // keyboard user begins, so focus never sits on the hidden clipboard field.
  useEffect(() => {
    if (phase === 'ready' && canvasEl?.contains(document.activeElement)) lookupInputRef.current?.focus();
  }, [phase, canvasEl]);

  // A prompt that has been answered gives focus back to Cancel, not to the element that was removed.
  const prompting = confirming || replacing !== null;
  useEffect(() => {
    if (prompting || !restoreCancelFocusRef.current) return;
    restoreCancelFocusRef.current = false;
    cancelRef.current?.focus();
  }, [prompting]);

  // Live analysis: re-read the drawing a moment after each edit and ask the server for its numbers.
  useEffect(() => {
    const session = sessionRef.current;
    if (!open || phase !== 'ready' || !session) return undefined;
    const { ketcher, mod } = session;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pasteTimer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let run = 0;

    const note = (text: string) => setAnalysis({ kind: 'note', text });
    const analyse = async () => {
      const mine = ++run;
      controller?.abort();
      controller = new AbortController();
      try {
        const report = inspectDrawing(await mod.readDrawing(ketcher));
        if (mine !== run) return;
        // A message about an earlier drawing goes once the drawing has changed, undo included.
        setNotice((current) => (current?.drawing && current.drawing !== report.fingerprint ? null : current));
        if (report.atomCount === 0) return setAnalysis({ kind: 'idle' });
        if (report.hasReaction || ketcher.containsReaction()) {
          return note(
            reactionModeRef.current
              ? 'Reactants go left of the arrow, reagents and catalysts over it, the product on the right.'
              : 'A reaction has no single set of properties.',
          );
        }
        if (report.nonMolecule.length > 0) {
          return note(`This drawing has ${joinPhrases(report.nonMolecule)}, which a stored structure can’t hold.`);
        }
        if (report.queryFeatures.length > 0) {
          if (!allowQueryRef.current || reactionModeRef.current) {
            return note('A search pattern has no fixed formula — properties apply to specific molecules.');
          }
          // The pattern the search will use is shown here, so the drawn and the typed forms are never silently different.
          const smarts = (await ketcher.getSmarts()).trim();
          if (mine !== run) return;
          return note(`Will search as ${smarts}. A search pattern has no fixed formula, so no properties are shown.`);
        }
        const smiles = (await ketcher.getSmiles()).trim();
        if (mine !== run) return;
        if (!smiles || smiles.length > MAX_STRUCTURE_LENGTH) return note('This structure is too large to analyse.');
        const analysed = await askServer<StructureAnalysis>(`/api/structure/properties?smiles=${encodeURIComponent(smiles)}`, controller.signal);
        if (mine !== run) return;
        if (!analysed) return note('Not a complete structure yet — check for atoms with too many bonds.');
        // No fixed formula (R-group placeholders): the server's note, and no numbers at all.
        if (analysed.formula === null) return note(analysed.formulaNote);
        setAnalysis({ kind: 'values', values: analysed, stale: false });
      } catch {
        if (mine === run) note('Properties are unavailable right now.');
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      // Keep the last numbers on screen, dimmed, until the new ones arrive. Already dimmed: nothing to change.
      setAnalysis((current) => (current.kind === 'values' && !current.stale ? { ...current, stale: true } : current));
      timer = setTimeout(() => void analyse(), ANALYSIS_DELAY_MS);
    };
    // Ketcher's paste does not always raise a change, and its text arrives a moment later: read after both.
    const onPaste = () => {
      schedule();
      clearTimeout(pasteTimer);
      pasteTimer = setTimeout(schedule, 900);
    };

    const subscription = ketcher.editor.subscribe('change', schedule);
    document.addEventListener('paste', onPaste);
    void analyse();
    return () => {
      run += 1;
      clearTimeout(timer);
      clearTimeout(pasteTimer);
      controller?.abort();
      ketcher.editor.unsubscribe('change', subscription);
      document.removeEventListener('paste', onPaste);
    };
  }, [open, phase, attempt]);

  /**
   * Puts `content` on the canvas as an edit (undoable, and it counts as a change). Ketcher neither
   * throws nor reports when it can't read the text (measured on 3.18: the canvas is simply left as it
   * was), so the outcome is read from the drawing before and after. A reaction that arrives in molecule
   * mode is put back, so the drawing the user had is not lost.
   */
  const placeOnCanvas = async (session: Session, content: string): Promise<Placement> => {
    const { ketcher, mod } = session;
    editorErrorRef.current = false;
    const beforeKet = await mod.readDrawing(ketcher);
    const before = inspectDrawing(beforeKet);
    try {
      await ketcher.setMolecule(content);
    } catch {
      editorErrorRef.current = true;
    }
    const after = inspectDrawing(await mod.readDrawing(ketcher));
    if (editorErrorRef.current) return { outcome: 'failed', report: after };
    if (after.atomCount === 0 || after.fingerprint === before.fingerprint) return { outcome: 'unchanged', report: after };
    if ((after.hasReaction || ketcher.containsReaction()) && !reactionModeRef.current) {
      // A reaction read out of a text that looked like a molecule (a binary CDX, say): put the drawing back.
      if (before.atomCount > 0) await ketcher.setMolecule(beforeKet);
      else ketcher.editor.clear();
      return { outcome: 'reaction', report: before };
    }
    return { outcome: 'placed', report: after };
  };

  /**
   * Ketcher's hotkeys (Ctrl/⌘ Z and the rest) act from its own clipboard field. From the dialog's
   * container, or from a control in it, the same keys did nothing once a structure was placed by name
   * or by file. Focus therefore goes to the clipboard field after a placement, where Ketcher expects it.
   */
  const keepEditorKeys = (placement: Placement) => {
    if (placement.outcome === 'placed') contentEl?.querySelector<HTMLTextAreaElement>('textarea[class*="cliparea"]')?.focus();
  };

  /** Puts a pending file or match on the canvas and sets the notice. Returns what happened, or null if nothing was placed. */
  const placePending = async (session: Session, pending: Pending): Promise<Placement | null> => {
    if (pending.kind === 'match') {
      const placement = await placeOnCanvas(session, pending.molfile);
      if (sessionRef.current === session) {
        setNotice(matchNotice(pending, placement));
        keepEditorKeys(placement);
      }
      return placement;
    }
    const { file } = pending;
    if (file.size > MAX_FILE_BYTES) {
      setNotice(error(`“${file.name}” is too large to open (the limit is 2 MB).`));
      return null;
    }
    const text = await readStructureFile(file);
    if (sessionRef.current !== session) return null;
    if (!text.trim()) {
      setNotice(error(`“${file.name}” is empty.`));
      return null;
    }
    // Read from the file itself: Ketcher's import of a reaction keeps the first molecule and says nothing more.
    if (fileHoldsReaction(text)) {
      if (!reactionModeRef.current) {
        setNotice(error(REACTION_REFUSAL));
        return null;
      }
      if (/^\$RXN\b/m.test(text.trim())) {
        setNotice(error(RXN_IN_ROUTE));
        return null;
      }
    }
    const records = molfileRecordCount(text);
    if (records > 1) {
      setNotice(error(`“${file.name}” holds ${records} structures. Open one structure at a time.`));
      return null;
    }
    const placement = await placeOnCanvas(session, text);
    if (sessionRef.current === session) {
      setNotice(fileNotice(file.name, placement));
      keepEditorKeys(placement);
    }
    return placement;
  };

  /** True when there is nothing on the canvas to replace. A drawing that can't be read counts as one to keep. */
  const canvasIsEmpty = async (session: Session): Promise<boolean> => {
    try {
      return inspectDrawing(await session.mod.readDrawing(session.ketcher)).atomCount === 0;
    } catch {
      return false;
    }
  };

  /** Loads a structure file: at once onto an empty canvas, otherwise after the user says so. */
  async function openFile(file: File | undefined) {
    const session = sessionRef.current;
    if (!file || !session) return;
    if (busyRef.current) return setNotice(error('Wait for the current lookup to finish, then open the file again.'));
    if (file.size > MAX_FILE_BYTES) return setNotice(error(`“${file.name}” is too large to open (the limit is 2 MB).`));
    busyRef.current = true;
    setNotice(null);
    try {
      if (await canvasIsEmpty(session)) await placePending(session, { kind: 'file', file });
      else setReplacing({ kind: 'file', file });
    } catch {
      if (sessionRef.current === session) setNotice(error(`“${file.name}” couldn’t be opened as a structure.`));
    } finally {
      busyRef.current = false;
      resumeClose();
    }
  }

  /** Replace the drawing with what was waiting for the user's answer. */
  async function confirmReplace() {
    const session = sessionRef.current;
    const pending = replacing;
    if (!session || !pending || busyRef.current) return;
    setReplacing(null);
    busyRef.current = true;
    try {
      await placePending(session, pending);
    } catch {
      if (sessionRef.current === session) {
        setNotice(
          error(pending.kind === 'file' ? `“${pending.file.name}” couldn’t be opened as a structure.` : `${pending.name} couldn’t be drawn: the editor rejected its structure.`),
        );
      }
    } finally {
      busyRef.current = false;
      resumeClose();
    }
  }

  /** Name or CAS number → structure on the canvas. Close catalogue matches are offered when there is no exact one. */
  async function findByName(query: string) {
    const session = sessionRef.current;
    const q = query.trim();
    if (!session || busyRef.current || q.length < 2) return;
    const controller = new AbortController();
    lookupAbortRef.current = controller;
    busyRef.current = true;
    setFinding(true);
    setSuggestions([]);
    setNotice({ tone: 'info', text: `Looking up “${short(q)}”…`, fromLookup: true });
    try {
      const result = await askServer<NameLookupResult>(`/api/structure/lookup?q=${encodeURIComponent(q)}`, controller.signal);
      if (sessionRef.current !== session || controller.signal.aborted) return;
      if (result?.match) {
        const match: Pending = {
          kind: 'match',
          name: result.match.name,
          molfile: result.match.molfile,
          from: result.match.source === 'catalogue' ? 'the catalogue' : 'its systematic name (OPSIN)',
        };
        if (await canvasIsEmpty(session)) {
          const placement = await placePending(session, match);
          if (placement?.outcome === 'placed' && sessionRef.current === session) setNameQuery('');
        } else {
          setNotice(null);
          setReplacing(match);
        }
      } else if (result?.suggestions.length) {
        setSuggestions(result.suggestions);
      } else {
        setNotice({
          ...error(
            result?.externalLookup
              ? `No structure found for “${short(q)}”. Try its systematic name or a CAS number from the catalogue.`
              : `No catalogue match for “${short(q)}”. Try a CAS number or a synonym.`,
          ),
          fromLookup: true,
        });
      }
    } catch {
      if (controller.signal.aborted || sessionRef.current !== session) return;
      setNotice(error('The name couldn’t be looked up — the server didn’t respond.'));
    } finally {
      if (lookupAbortRef.current === controller) lookupAbortRef.current = null;
      busyRef.current = false;
      setFinding(false);
      resumeClose();
    }
  }

  /** Parks the editor as the canvas element is removed, before React takes the DOM away from under it. */
  const setCanvas = useCallback((element: HTMLDivElement | null) => {
    setCanvasEl(element);
    return () => {
      if (element) moduleRef.current?.detachEditor(element);
      setCanvasEl(null);
    };
  }, []);

  /** Every way of leaving without applying goes through here. */
  const requestClose = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return onOpenChange(false); // still loading, or failed: there is nothing to lose
    if (busyRef.current) {
      // A lookup is abandoned. A file being read or placed is left to finish, and the close follows it.
      lookupAbortRef.current?.abort();
      closeWhenIdleRef.current = true;
      return;
    }
    busyRef.current = true;
    let changed = true; // if the drawing can't be read, assume there is something to lose
    try {
      changed = inspectDrawing(await session.mod.readDrawing(session.ketcher)).fingerprint !== session.baseline;
    } catch {
      /* keep `changed` */
    } finally {
      busyRef.current = false;
    }
    if (sessionRef.current !== session) return; // closed or reloaded while we were reading
    if (changed) {
      setReplacing(null);
      setConfirming(true);
    } else {
      onOpenChange(false);
    }
  }, [onOpenChange]);
  requestCloseRef.current = () => void requestClose();

  /** A close asked for while something was in flight happens now that nothing is. */
  function resumeClose() {
    if (!closeWhenIdleRef.current) return;
    closeWhenIdleRef.current = false;
    requestCloseRef.current();
  }

  /** The drawing as the string to hand back, or the reason it can't be used. */
  async function resolveDrawing(session: Session): Promise<{ structure: string } | { problem: string }> {
    const { ketcher, mod } = session;
    let report: DrawingReport;
    try {
      report = inspectDrawing(await mod.readDrawing(ketcher));
    } catch {
      return { problem: 'The editor couldn’t read this drawing. Try again, or simplify it.' };
    }

    // Unchanged: hand back exactly what we were given.
    if (session.original !== null && report.fingerprint === session.baseline) return { structure: session.original };

    if (report.hasReaction || ketcher.containsReaction()) {
      return { problem: REACTION_REFUSAL };
    }
    if (report.atomCount === 0) return { problem: 'The canvas is empty. Draw a structure, or cancel.' };
    if (report.nonMolecule.length > 0) {
      return {
        problem: `This drawing has ${joinPhrases(report.nonMolecule)}, which a stored structure can’t hold. Remove ${report.nonMolecule.length > 1 ? 'them' : 'it'} and try again.`,
      };
    }

    const isQuery = report.queryFeatures.length > 0;
    if (isQuery && !allowQueryRef.current) {
      const many = report.queryFeatures.length > 1;
      return {
        problem: `This drawing uses ${joinPhrases(report.queryFeatures)} — ${many ? 'features' : 'a feature'} for search patterns, which a stored structure can’t hold. Replace ${many ? 'them' : 'it'} with specific atoms and bonds.`,
      };
    }

    let written: string;
    try {
      written = (isQuery ? await ketcher.getSmarts() : await ketcher.getSmiles()).trim();
    } catch {
      return { problem: `This drawing can’t be written as ${isQuery ? 'SMARTS' : 'SMILES'}. Simplify it and try again.` };
    }
    const tooLong = (text: string) =>
      `This structure is too large (${text.length} characters as ${isQuery ? 'SMARTS' : 'SMILES'}; the limit is ${MAX_STRUCTURE_LENGTH}).`;
    if (!written) return { problem: 'The editor couldn’t read this drawing. Try again, or simplify it.' };
    if (written.length > MAX_STRUCTURE_LENGTH) return { problem: tooLong(written) };

    let checked: { structure: string } | null;
    try {
      checked = await askServer<{ structure: string }>(
        `/api/structure/check?structure=${encodeURIComponent(written)}${allowQuery ? '&query=1' : ''}`,
      );
    } catch {
      return { problem: 'The drawing couldn’t be checked — the server didn’t respond. It is still here; try again.' };
    }
    if (!checked) {
      return {
        problem: 'This drawing isn’t a structure ASTRA can read. Look for atoms with too many bonds or an unfinished fragment, then try again.',
      };
    }
    if (checked.structure.length > MAX_STRUCTURE_LENGTH) return { problem: tooLong(checked.structure) };
    return { structure: checked.structure };
  }

  /** Reaction mode: the drawing read into route inputs, or the reason it can't be. */
  async function resolveReaction(session: Session): Promise<{ reading: ReactionReading } | { problem: string }> {
    const { ketcher, mod } = session;
    let report: DrawingReport;
    try {
      report = inspectDrawing(await mod.readDrawing(ketcher));
    } catch {
      return { problem: 'The editor couldn’t read this drawing. Try again, or simplify it.' };
    }
    if (report.atomCount === 0) return { problem: 'The canvas is empty. Draw the reaction, or cancel.' };
    if (!(report.hasReaction || ketcher.containsReaction())) {
      return { problem: 'There is no reaction arrow yet. Add one from the left toolbar: inputs on its left, the product on its right.' };
    }
    if (report.queryFeatures.length > 0) {
      return { problem: `This drawing uses ${joinPhrases(report.queryFeatures)}, which a route input can’t hold. Use specific atoms and bonds.` };
    }
    if (report.nonMolecule.length > 0) {
      return { problem: `This drawing has ${joinPhrases(report.nonMolecule)}, which a route input can’t hold. Remove it and try again.` };
    }
    let written: string;
    try {
      written = (await ketcher.getSmiles()).trim();
    } catch {
      return { problem: 'This reaction can’t be written out. Simplify it and try again.' };
    }
    try {
      const response = await fetch(
        `/api/structure/reaction?smiles=${encodeURIComponent(written)}${reactionProductId ? `&productId=${encodeURIComponent(reactionProductId)}` : ''}`,
        { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
      );
      const body = (await response.json()) as { data?: ReactionReading; error?: { fields?: { smiles?: string } } };
      if (response.status === 422) return { problem: body.error?.fields?.smiles ?? 'This drawing isn’t a reaction ASTRA can read.' };
      if (!response.ok || !body.data) throw new Error('failed');
      return { reading: body.data };
    } catch {
      return { problem: 'The reaction couldn’t be checked — the server didn’t respond. It is still here; try again.' };
    }
  }

  /**
   * Saves the drawing as a PNG picture. Only a specific molecule has one: a reaction, a search pattern or a
   * non-molecule part is refused here with the reason, as Use structure would refuse it.
   */
  async function savePicture() {
    const session = sessionRef.current;
    if (!session || pictureBusy) return;
    setPictureBusy(true);
    try {
      const report = inspectDrawing(await session.mod.readDrawing(session.ketcher));
      if (report.atomCount === 0) return setNotice(error('The canvas is empty. Draw a structure, then save its picture.'));
      if (report.hasReaction || session.ketcher.containsReaction()) {
        return setNotice(error('A reaction has no single picture. Save one product at a time.'));
      }
      if (report.queryFeatures.length > 0) {
        return setNotice(error('A search pattern has no picture to save. Draw a specific molecule to save one.'));
      }
      if (report.nonMolecule.length > 0) {
        return setNotice(error(`This drawing has ${joinPhrases(report.nonMolecule)}, which a picture can’t show.`));
      }
      const smiles = (await session.ketcher.getSmiles()).trim();
      if (!smiles || smiles.length > MAX_STRUCTURE_LENGTH) {
        return setNotice(error('This structure is too large to save as a picture.'));
      }
      await downloadPicture(smiles, 'drawn-structure', 'png');
      // The drawing itself is kept too, so it can be opened and edited again from Saved drawings.
      const ket = await session.mod.readDrawing(session.ketcher);
      setNotice(
        addSavedDrawing({ smiles, ket })
          ? { tone: 'info', text: 'Saved. The picture downloaded as drawn-structure.png, and the drawing is under Saved drawings.' }
          : error('The picture downloaded, but this browser has no room to keep the drawing for editing.'),
      );
    } catch {
      setNotice(error('The picture couldn’t be saved. Try again.'));
    } finally {
      setPictureBusy(false);
    }
  }

  async function apply() {
    const session = sessionRef.current;
    if (!session || phase !== 'ready' || busyRef.current) return;
    busyRef.current = true;
    setApplying(true);
    setNotice(null);
    try {
      if (onApplyReaction) {
        const reaction = await resolveReaction(session);
        if (sessionRef.current !== session) return;
        if ('problem' in reaction) {
          setNotice(error(reaction.problem));
          return;
        }
        closeWhenIdleRef.current = false;
        onApplyReaction(reaction.reading);
        onOpenChange(false);
        return;
      }
      const result = await resolveDrawing(session);
      if (sessionRef.current !== session) return; // the dialog was closed or reloaded meanwhile
      if ('problem' in result) {
        setNotice(error(result.problem));
        return;
      }
      closeWhenIdleRef.current = false;
      onApply(result.structure);
      onOpenChange(false);
    } finally {
      busyRef.current = false;
      setApplying(false);
      resumeClose();
    }
  }

  // Drops and Ctrl/⌘ O are caught on the dialog itself, in capture phase: Ketcher's canvas is a separate
  // React root, so React handlers here would not see events from inside it, and Ketcher would load a file
  // on its own (without the size limit or the notice). Read through a ref, so the listeners stay put.
  // The placeholder keeps the signature the real drop handler is assigned with below.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const latest = useRef({ phase, openFile, chooseFile: () => {}, drop: (_file: File | undefined) => {} });
  latest.current = {
    phase,
    openFile,
    chooseFile: () => {
      if (phase === 'ready' && !busyRef.current) fileInputRef.current?.click();
    },
    drop: (file: File | undefined) => {
      if (phase !== 'ready') return setNotice({ tone: 'info', text: 'The editor is still loading. Drop the file again when it is ready.' });
      void openFile(file);
    },
  };
  useEffect(() => {
    if (!contentEl) return undefined;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const onDragEnter = (e: DragEvent) => {
      if (hasFiles(e) && latest.current.phase === 'ready') setDropping(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = latest.current.phase === 'ready' ? 'copy' : 'none';
    };
    const onDragLeave = (e: DragEvent) => {
      if (!contentEl.contains(e.relatedTarget as Node | null)) setDropping(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropping(false);
      latest.current.drop(e.dataTransfer?.files[0]);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      // Ketcher's own Open (⌘/Ctrl O) skips the size limit and the notice. Open file is the way in.
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        e.stopPropagation();
        latest.current.chooseFile();
      }
    };
    contentEl.addEventListener('dragenter', onDragEnter, true);
    contentEl.addEventListener('dragover', onDragOver, true);
    contentEl.addEventListener('dragleave', onDragLeave, true);
    contentEl.addEventListener('drop', onDrop, true);
    contentEl.addEventListener('keydown', onKeyDown, true);
    return () => {
      contentEl.removeEventListener('dragenter', onDragEnter, true);
      contentEl.removeEventListener('dragover', onDragOver, true);
      contentEl.removeEventListener('dragleave', onDragLeave, true);
      contentEl.removeEventListener('drop', onDrop, true);
      contentEl.removeEventListener('keydown', onKeyDown, true);
    };
  }, [contentEl]);

  return (
    <RDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else if (popupEscapeRef.current) popupEscapeRef.current = false;
        else void requestClose();
      }}
    >
      <RDialog.Portal>
        <RDialog.Overlay className="vbds-dialog-scrim" />
        <RDialog.Content
          ref={setContentEl}
          className="astra-sketcher"
          data-dropping={dropping || undefined}
          onOpenAutoFocus={(e) => {
            // Start where the user can type: the name or CAS field. Not Ketcher's hidden clipboard.
            e.preventDefault();
            lookupInputRef.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            // Radix would focus its own trigger, which this dialog does not have. Focus returns to what opened it.
            e.preventDefault();
            const opener = openerRef.current;
            if (opener?.isConnected) opener.focus();
          }}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onFocusOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={() => {
            // Escape closes Ketcher's own popup (periodic table, atom properties…) first; only a
            // bare Escape on the canvas leaves the dialog. Don't preventDefault here — Ketcher's own
            // handler needs the keystroke. Radix is stopped from closing us via `popupEscapeRef`.
            const popup = canvasEl?.querySelector('dialog[open]');
            popupEscapeRef.current = Boolean(
              popup ?? canvasEl?.querySelector('[role="dialog"], [class*="Dialog-module"], [class*="Modal"]'),
            );
            // Observed: with focus on one of our buttons (e.g. just after "Use structure") Ketcher's popup
            // ignores Escape, and the key would otherwise do nothing at all.
            if (popup) {
              // Give Ketcher a frame to handle it; if the popup is still there, press its own close
              // button — that goes through Ketcher's handlers, so its state stays consistent.
              setTimeout(() => {
                if (!popup.isConnected || !popup.hasAttribute('open')) return;
                const close =
                  popup.querySelector<HTMLElement>('[class*="buttonTop"]') ??
                  [...popup.querySelectorAll<HTMLElement>('button')].find((b) => /^(cancel|close)/i.test(b.textContent?.trim() ?? ''));
                close?.click();
              }, 120);
            }
          }}
        >
          <header className="astra-sketcher__head">
            <span className="astra-sketcher__icon" aria-hidden="true">
              <PenTool size={16} />
            </span>
            <div className="astra-sketcher__titles">
              <RDialog.Title className="astra-sketcher__title">{title}</RDialog.Title>
              <RDialog.Description className="astra-sketcher__desc">
                {reactionMode ? (
                  <>
                    Draw what goes in on the left of an arrow, reagents and catalysts over it, and the product on the
                    right. <b>Use reaction</b> fills the route’s inputs from the drawing.
                  </>
                ) : (
                  <>
                    Draw with the tools around the canvas, paste a structure (Ctrl/⌘ V), or drop a ChemDraw or MOL file
                    here. <b>Use structure</b> copies it back as SMILES
                    {allowQuery ? ' — or as SMARTS, if it uses query features such as atom lists or “any” bonds' : ''}.
                    Drawing on the canvas needs a pointer; keyboard users can find a structure by name or CAS number, or
                    open a file.
                  </>
                )}
              </RDialog.Description>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={FILE_ACCEPT}
              hidden
              onChange={(e) => {
                void openFile(e.target.files?.[0]);
                e.target.value = ''; // the same file can be picked again
              }}
            />
            <Button
              variant="outlined"
              size="sm"
              icon={<FileUp size={14} />}
              disabled={phase !== 'ready'}
              onClick={() => fileInputRef.current?.click()}
            >
              Open file
            </Button>
            <IconButton icon={<X size={16} />} label="Close the structure editor" variant="plain" onClick={() => void requestClose()} />
          </header>

          <div className="astra-sketcher__lookup">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation(); // this dialog can sit inside another form (the route editor)
                void findByName(nameQuery);
              }}
            >
              <TextField
                ref={lookupInputRef}
                label={reactionMode ? 'Add a substance by name or CAS number' : 'Find a structure by name or CAS number'}
                placeholder="e.g. vanillin or 121-33-5"
                fullWidth
                value={nameQuery}
                maxLength={200}
                onChange={(e) => {
                  setNameQuery(e.target.value);
                  setSuggestions([]);
                  // A message about the last query describes a query that is no longer in the field.
                  setNotice((current) => (current?.fromLookup ? null : current));
                }}
                leadingIcon={<Search size={14} />}
                autoComplete="off"
                spellCheck={false}
                disabled={phase === 'failed'}
              />
              <Button type="submit" variant="outlined" size="sm" loading={finding} disabled={phase !== 'ready' || nameQuery.trim().length < 2}>
                Draw it
              </Button>
            </form>
            {suggestions.length > 0 && (
              <>
                <span className="astra-sketcher__lookup-hint">No exact match — did you mean:</span>
                <span className="astra-sketcher__suggestions">
                  {suggestions.map((s) => (
                    <Chip key={s.casNumber} label={s.name} onClick={() => void findByName(s.casNumber)} />
                  ))}
                </span>
              </>
            )}
          </div>

          <div className="astra-sketcher__canvas" ref={setCanvas}>
            {phase === 'loading' && (
              <div className="astra-sketcher__loading" role="status">
                <span className="vbds-spinner" aria-hidden="true" />
                Loading the structure editor…
              </div>
            )}
            {phase === 'failed' && (
              <div className="astra-sketcher__loading">
                <Button variant="outlined" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </Button>
              </div>
            )}
          </div>

          <AnalysisStrip analysis={analysis} />

          <footer className="astra-sketcher__foot">
            {replacing ? (
              <>
                <p className="astra-sketcher__notice astra-sketcher__notice--confirm" role="alert">
                  Replace your drawing?
                </p>
                <Button
                  variant="ghost"
                  autoFocus
                  onClick={() => {
                    restoreCancelFocusRef.current = true;
                    setReplacing(null);
                  }}
                >
                  Keep drawing
                </Button>
                <Button onClick={() => void confirmReplace()}>Replace</Button>
              </>
            ) : confirming ? (
              <>
                <p className="astra-sketcher__notice astra-sketcher__notice--confirm" role="alert">
                  Discard your drawing?
                </p>
                <Button
                  variant="ghost"
                  autoFocus
                  onClick={() => {
                    restoreCancelFocusRef.current = true;
                    setConfirming(false);
                  }}
                >
                  Keep editing
                </Button>
                <Button variant="danger" onClick={() => onOpenChange(false)}>
                  Discard
                </Button>
              </>
            ) : (
              <>
                <p
                  className={`astra-sketcher__notice${notice?.tone === 'info' ? ' astra-sketcher__notice--info' : ''}`}
                  role="status"
                  aria-live="polite"
                >
                  {notice?.text}
                </p>
                <Button
                  variant="outlined"
                  icon={<Download size={14} />}
                  loading={pictureBusy}
                  disabled={phase !== 'ready' || applying || pictureBusy}
                  onClick={() => void savePicture()}
                >
                  Save picture
                </Button>
                <Button ref={cancelRef} variant="ghost" disabled={applying} onClick={() => void requestClose()}>
                  Cancel
                </Button>
                <Button onClick={() => void apply()} loading={applying} disabled={phase !== 'ready'}>
                  {reactionMode ? 'Use reaction' : 'Use structure'}
                </Button>
              </>
            )}
          </footer>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/** ChemDraw's "Analysis" window, as one line under the canvas. */
function AnalysisStrip({ analysis }: { analysis: Analysis }) {
  if (analysis.kind !== 'values') {
    return (
      <div className="astra-analysis astra-analysis--empty">
        {analysis.kind === 'note' ? analysis.text : 'Formula, mass and calculated properties appear here as you draw.'}
      </div>
    );
  }
  const { values, stale } = analysis;
  const items: Array<[string, ReactNode]> = [
    ['Formula', <Formula key="f" value={values.formula} />],
    ['Mol. weight', values.molecularWeight.toFixed(2)],
    ['Exact mass', values.exactMass.toFixed(4)],
    ['cLogP', values.logP.toFixed(2)],
    ['TPSA', `${values.tpsa.toFixed(1)} Å²`],
    ['H-bond donors / acceptors', `${values.hBondDonors} / ${values.hBondAcceptors}`],
    ['Rotatable bonds', values.rotatableBonds],
  ];
  return (
    <dl className="astra-analysis" data-stale={stale || undefined}>
      {items.map(([term, value]) => (
        <div className="astra-analysis__item" key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      {values.composition.length > 0 && (
        <div className="astra-analysis__item astra-analysis__item--wide">
          <dt>Elemental analysis</dt>
          <dd>{values.composition.map((c) => `${c.symbol} ${c.percent.toFixed(2)}`).join(' · ')} %</dd>
        </div>
      )}
    </dl>
  );
}
