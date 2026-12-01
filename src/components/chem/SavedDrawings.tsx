'use client';

import { Download, X } from 'lucide-react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { downloadPicture } from './StructureExport';
import { StructureSvg } from './StructureSvg';
import {
  parseSavedDrawings,
  removeSavedDrawing,
  savedDrawingsSnapshot,
  subscribeSavedDrawings,
  type SavedDrawing,
} from './saved-drawings';

/* ════════════════════════════════════════════════════════════════════
   The drawings saved as pictures, under the structure search box.
   A click opens the drawing in the editor so it can be changed; the
   download button saves its picture again; × forgets it.
   The list is read from this browser only (see saved-drawings.ts).
   ════════════════════════════════════════════════════════════════════ */

export function SavedDrawings({ onOpen }: { onOpen: (drawing: SavedDrawing) => void }) {
  // The server renders nothing here (no browser storage there), so the first client render matches it.
  const raw = useSyncExternalStore(subscribeSavedDrawings, savedDrawingsSnapshot, () => '[]');
  const drawings = useMemo(() => parseSavedDrawings(raw), [raw]);
  const [failed, setFailed] = useState<string | null>(null);

  if (drawings.length === 0) return null;

  async function download(smiles: string) {
    setFailed(null);
    try {
      await downloadPicture(smiles, 'drawn-structure', 'png');
    } catch {
      setFailed('That picture couldn’t be downloaded. Try again.');
    }
  }

  return (
    <section className="astra-saved" aria-labelledby="astra-saved-title">
      <h3 className="astra-saved__title" id="astra-saved-title">
        Saved drawings <span className="astra-saved__count">{drawings.length}</span>
      </h3>
      <ul className="astra-saved__list">
        {drawings.map((drawing) => (
          <li key={drawing.id} className="astra-saved__item">
            <button
              type="button"
              className="astra-saved__open"
              onClick={() => onOpen(drawing)}
              aria-label={`Edit the drawing ${drawing.smiles}`}
            >
              <SavedThumb smiles={drawing.smiles} />
              <span className="astra-saved__smiles">{drawing.smiles}</span>
            </button>
            <div className="astra-saved__tools">
              <button
                type="button"
                className="astra-saved__tool"
                title="Download the picture"
                aria-label={`Download the picture of ${drawing.smiles}`}
                onClick={() => void download(drawing.smiles)}
              >
                <Download size={12} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="astra-saved__tool"
                title="Remove from saved drawings"
                aria-label={`Remove ${drawing.smiles} from saved drawings`}
                onClick={() => removeSavedDrawing(drawing.id)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {failed && (
        <p className="astra-saved__error" role="alert">
          {failed}
        </p>
      )}
    </section>
  );
}

/** The thumbnail is drawn by the server from the stored SMILES, the same way every other structure is. */
function SavedThumb({ smiles }: { smiles: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(`/api/structure/depict?smiles=${encodeURIComponent(smiles)}&w=240&h=144`)
      .then((response) => (response.ok ? (response.json() as Promise<{ data?: { svg: string } }>) : null))
      .then((body) => {
        if (alive) setSvg(body?.data?.svg ?? null);
      })
      .catch(() => {
        if (alive) setSvg(null);
      });
    return () => {
      alive = false;
    };
  }, [smiles]);
  return <StructureSvg svg={svg} label={`Structure of ${smiles}`} size="xs" />;
}
