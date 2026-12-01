'use client';

import type { Ketcher } from 'ketcher-core';
import { Editor } from 'ketcher-react';
import 'ketcher-react/dist/index.css';
import { StandaloneStructServiceProvider } from 'ketcher-standalone/dist/binaryWasmNoRender';
import { Component, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

/* ════════════════════════════════════════════════════════════════════
   Ketcher (EPAM, Apache-2.0) — the drawing canvas.

   Never import this module statically: it pulls ~3.3 MB (gzip) of editor
   and Indigo WASM, and it touches `window` at import time. Load it only
   through StructureEditorDialog, which `import()`s it on first open, so the
   cost is paid only when someone opens the editor.

   One editor for the page's lifetime. Ketcher registers document- and
   window-level listeners that it never removes, so mounting a fresh editor
   per open leaked ~800 listeners each time (mousemove handling was ~140×
   slower after 20 opens). Instead it is mounted once into a detached host
   element; each dialog open attaches that element, each close detaches it.
   Reopening is instant and nothing accumulates.

   `binaryWasmNoRender`: Indigo runs as a separate .wasm in a Web Worker
   (compressible, streamed, off the main thread) and without its image
   renderer — Ketcher draws its own canvas and RDKit draws everywhere
   else in ASTRA.
   ════════════════════════════════════════════════════════════════════ */

/**
 * ASTRA stores single molecules as SMILES. Everything that cannot be kept in that
 * form is hidden rather than offered and then refused: atom mapping, R-groups,
 * S-groups, shapes, images and text, image recognition, 3D, Ketcher's own file
 * open (it skips the dialog's size limit and notices), and the links that leave
 * the app (help, about). Fullscreen would fight the dialog.
 *
 * Names are Ketcher's button keys (see `isHidden` calls in ketcher-react), not
 * the test ids on the buttons: the shape group is `shapes`, the image tool `images`.
 *
 * The reaction arrow and "+" tools are NOT in this list. The button set is fixed
 * when the one editor is created, and one use — drawing a route in the route
 * editor — needs them. They stay in the toolbar and are hidden with CSS unless the
 * host carries `data-reactions` (see `attachEditor` and `.astra-sketcher__host`).
 * A reaction drawn anyway, by hotkey, is still refused where a molecule is wanted.
 */
const HIDDEN_BUTTONS = [
  'recognize', 'miew', 'settings', 'help', 'about', 'fullscreen', 'sgroup',
  'reaction-mapping-tools', 'reaction-automap', 'reaction-map', 'reaction-unmap',
  'rgroup', 'rgroup-label', 'rgroup-fragment', 'rgroup-attpoints',
  'shapes', 'shape-ellipse', 'shape-rectangle', 'shape-line', 'text', 'create-monomer',
  'images', 'open',
] as const;

const BUTTONS = Object.fromEntries(HIDDEN_BUTTONS.map((name) => [name, { hidden: true }]));

interface Host {
  element: HTMLDivElement;
  root: Root;
  ketcher: Promise<Ketcher>;
  /** Keeps the toolbar's accessible names in step with Ketcher's re-renders. */
  names: MutationObserver;
}

let provider: StandaloneStructServiceProvider | null = null;
let host: Host | null = null;
let parking: HTMLDivElement | null = null;
/** Who gets the editor's errors right now — the open dialog, if any. */
let errorSink: ((message: string) => void) | null = null;
/** Who hears that the editor crashed and was discarded — the open dialog, if any. */
let crashSink: (() => void) | null = null;

/**
 * Where the editor waits between opens. It must stay in the document at a real size:
 * Ketcher measures SVG lengths while it re-renders, and a detached (or zero-size)
 * tree throws "Could not resolve relative length" from its ruler and unmounts itself.
 */
function park(element: HTMLElement): void {
  if (!parking) {
    parking = document.createElement('div');
    parking.setAttribute('aria-hidden', 'true');
    parking.setAttribute('inert', '');
    Object.assign(parking.style, {
      position: 'fixed',
      left: '-20000px',
      top: '0',
      width: '1100px',
      height: '700px',
      visibility: 'hidden',
      pointerEvents: 'none',
    });
    document.body.appendChild(parking);
  }
  parking.appendChild(element);
}

/**
 * Ketcher's toolbar says "T" for every ring template and "1" for the bond tool, and
 * gives its icon-only buttons no name. Each button gets its title as its name, and
 * the two that have neither get one here. The clipboard field is not a tab stop and
 * is hidden from assistive technology: it is only where Ketcher takes pasted text.
 */
function nameControls(root: HTMLElement): void {
  for (const button of root.querySelectorAll<HTMLElement>('button[title]')) {
    const title = button.getAttribute('title') ?? '';
    if (title && button.getAttribute('aria-label') !== title) button.setAttribute('aria-label', title);
  }
  const copyOptions = root.querySelector<HTMLElement>('[data-testid="copy-button-dropdown-triangle"]');
  if (copyOptions && !copyOptions.getAttribute('aria-label')) copyOptions.setAttribute('aria-label', 'Copy options');
  const clipboard = root.querySelector<HTMLTextAreaElement>('textarea[class*="cliparea"]');
  if (clipboard) {
    clipboard.tabIndex = -1;
    clipboard.setAttribute('aria-hidden', 'true');
  }
}

/** Runs `nameControls` once now, and again (at most once a frame) whenever Ketcher re-renders. */
function watchNames(element: HTMLElement): MutationObserver {
  let frame = 0;
  const observer = new MutationObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      nameControls(element);
    });
  });
  observer.observe(element, { childList: true, subtree: true });
  nameControls(element);
  return observer;
}

/** Resolves once Ketcher's toolbar is in the DOM. The editor reports ready before its toolbar paints. */
function toolbarMounted(element: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let frames = 0;
    const check = () => {
      if (element.querySelector('[data-testid="bonds"]') || frames++ > 600) return resolve();
      requestAnimationFrame(check);
    };
    check();
  });
}

/**
 * Catches an error thrown while Ketcher renders. The editor is then discarded, so the
 * next open builds a fresh one instead of reattaching a dead root (which reports ready
 * and then fails every action).
 */
class EditorBoundary extends Component<{ onCrash: () => void; children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError(): { crashed: boolean } {
    return { crashed: true };
  }

  componentDidCatch(): void {
    this.props.onCrash();
  }

  render(): ReactNode {
    return this.state.crashed ? null : this.props.children;
  }
}

function createHost(): Host {
  const element = document.createElement('div');
  element.className = 'astra-sketcher__host';
  const root = createRoot(element);
  provider ??= new StandaloneStructServiceProvider();
  const ketcher = new Promise<Ketcher>((resolve) => {
    const onCrash = () => {
      if (host?.root !== root) return; // a discarded editor's late error is nobody's business
      discardEditor();
      crashSink?.();
    };
    root.render(
      <EditorBoundary onCrash={onCrash}>
        <Editor
          staticResourcesUrl=""
          structServiceProvider={provider!}
          buttons={BUTTONS}
          errorHandler={(message: string) => errorSink?.(message)}
          onInit={resolve}
          // ASTRA works with small molecules; the peptide/RNA editor is noise here.
          disableMacromoleculesEditor
        />
      </EditorBoundary>,
    );
  });
  return { element, root, ketcher, names: watchNames(element) };
}

/**
 * Puts the editor inside `container` and resolves with it once it is ready: initialised,
 * with its toolbar on screen. `reactions` shows the arrow and "+" tools for this open — off
 * everywhere a single molecule is wanted. `onCrash` is called if the editor fails after it
 * has started; the editor is then discarded and a retry builds a new one.
 */
export function attachEditor(
  container: HTMLElement,
  onError: (message: string) => void,
  options: { reactions?: boolean; onCrash?: () => void } = {},
): Promise<Ketcher> {
  errorSink = onError;
  crashSink = options.onCrash ?? null;
  if (!host) {
    host = createHost();
    park(host.element); // renders at a real size first
  }
  host.element.toggleAttribute('data-reactions', Boolean(options.reactions));
  container.appendChild(host.element);
  // Ketcher sizes itself from window resize events; the container is new to it.
  window.dispatchEvent(new Event('resize'));
  const current = host;
  return current.ketcher.then(async (ketcher) => {
    await toolbarMounted(current.element);
    return ketcher;
  });
}

/** Takes the editor out of the page (it stays alive for the next open). Pass the container it is leaving. */
export function detachEditor(from?: HTMLElement): void {
  // Only the owner of the editor may take it away: a stale teardown (an earlier dialog's
  // container being removed) must not park an editor that has since moved to a new one.
  if (!host || (from && host.element.parentElement !== from)) return;
  errorSink = null;
  crashSink = null;
  park(host.element);
}

/** Throws the editor away entirely — used when initialisation never completes, or it crashed, so a retry starts clean. */
export function discardEditor(): void {
  errorSink = null;
  crashSink = null;
  const stale = host;
  host = null;
  if (stale) {
    stale.names.disconnect();
    stale.element.remove();
    setTimeout(() => stale.root.unmount(), 0);
  }
}

/**
 * Replaces whatever is on the canvas with `content` (a molfile, SMILES or SMARTS), or
 * with nothing, and makes that the floor of the undo history.
 *
 * The history is cleared *after* loading: `setMolecule` records the load as an undoable
 * step, and leaving it there lets Ctrl/⌘ Z wipe the structure that was opened for editing.
 * Only `clear`, `setMolecule` and `clearHistory` are used — all part of Ketcher's typed API.
 */
export async function loadStructure(ketcher: Ketcher, content: string | null): Promise<void> {
  ketcher.editor.clear();
  try {
    if (content) await ketcher.setMolecule(content);
  } finally {
    ketcher.editor.clearHistory();
  }
}

/**
 * The drawing as KET — Ketcher's JSON format, written locally without Indigo.
 * `inspectDrawing` (lib/drawing) reads it: what the drawing contains, and whether it has changed.
 */
export function readDrawing(ketcher: Ketcher): Promise<string> {
  return ketcher.getKet();
}
