import { useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { Dialog } from '@base-ui/react/dialog';
import { Popup } from './controls.tsx';
import {
  RT,
  renderRange,
  RENDER_PRESETS,
  type RenderPresetName,
  type RenderProgress,
  type RenderState,
} from '../runtime.ts';
import { barT, tBar, DUR, fmt, SECTIONS } from '../model/song.ts';

const QUALITY_OPTIONS = Object.fromEntries(Object.entries(RENDER_PRESETS).map(([k, v]) => [k, v.label])) as Record<
  RenderPresetName,
  string
>;
export function RenderSheet({ onClose }: { onClose: () => void }) {
  const P = useProject(p => p),
    sel = useStudio(s => s.selection);
  const selClip = sel.kind === 'clip' ? P.clips.find(c => c.id === sel.id) : undefined;
  /* 'song', 'clip' or 's<section index>' */
  const ranges: Record<string, string> = {
    song: 'Whole song',
    ...(selClip ? { clip: 'Selected clip' } : {}),
    ...Object.fromEntries(SECTIONS.map(([a, , n], k) => ['s' + k, `${n} (${fmt(barT(Math.max(a, tBar(0))))})`])),
  };
  const [range, setRange] = useState('song'),
    [q, setQ] = useState<RenderPresetName>('draft'),
    [name, setName] = useState(P.variant === 'experts' ? 'Experts Only' : 'Where Your Heart Is');
  const [prog, setProg] = useState<RenderProgress | null>(null),
    [result, setResult] = useState<RenderState | null>(null);
  const span = () => {
    if (range === 'song') return [0, DUR];
    if (range === 'clip' && selClip) return [Math.max(0, barT(selClip.start)), Math.min(DUR, barT(selClip.end))];
    const s = SECTIONS[+range.slice(1)];
    return [Math.max(0, barT(s[0])), Math.min(DUR, barT(s[1]))];
  };
  const [t0, t1] = span(),
    preset = RENDER_PRESETS[q],
    frames = Math.round((t1 - t0) * preset.fps);
  const start = async () => {
    setResult(null);
    setProg({ done: 0, total: frames });
    const r = await renderRange(t0, t1, { ...preset, name: `${name} ${q}`.replace(/[^A-Za-z0-9 _.-]/g, '') }, setProg);
    setResult(r);
    setProg(null);
  };
  const busy = !!prog;
  return (
    <Dialog.Root
      open
      onOpenChange={o => {
        if (!o && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Render movie</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            Frames are rendered here and encoded with the song by the studio server into the “renders” folder.
          </Dialog.Description>
          <div className="row">
            <div className="lab static">Range</div>
            <div className="ctl">
              <Popup value={range} options={ranges} onChange={setRange} />
            </div>
          </div>
          <div className="row">
            <div className="lab static">Quality</div>
            <div className="ctl">
              <Popup value={q} options={QUALITY_OPTIONS} onChange={setQ} />
            </div>
          </div>
          <div className="row">
            <div className="lab static">File name</div>
            <div className="ctl">
              <input
                className="num"
                style={{ width: '100%', textAlign: 'left', fontFamily: 'var(--font)' }}
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
          </div>
          <div className="kv">
            <span>Length</span>
            <b>
              {fmt(t1 - t0)} · {frames} frames
            </b>
          </div>
          {prog && (
            <>
              <div className="progress">
                <i style={{ width: (100 * prog.done) / Math.max(1, prog.total) + '%' }} />
              </div>
              <div className="kv">
                <span>{prog.encoding ? 'Encoding MP4…' : `Frame ${prog.done} of ${prog.total}`}</span>
                <b>{prog.left != null ? `~${Math.round(prog.left)} s left` : ''}</b>
              </div>
            </>
          )}
          {result && (
            <div className="kv" style={{ color: result.status === 'done' ? 'var(--green)' : 'var(--red)' }}>
              <span>{result.status === 'done' ? 'Done' : result.status}</span>
              <b style={{ fontSize: 10.5 }}>{result.file || ''}</b>
            </div>
          )}
          <div className="actions">
            {busy ? (
              <button
                className="tb"
                onClick={() => {
                  if (RT.render) RT.render.stop = true;
                }}
              >
                Stop
              </button>
            ) : (
              <button className="tb" onClick={onClose}>
                Close
              </button>
            )}
            <button className="tb prominent" disabled={busy} onClick={start}>
              Render
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
