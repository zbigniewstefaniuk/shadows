import { useEffect, useEffectEvent, useState } from 'react';
import { useStudio, useProject } from '../store.ts';
import { Dialog } from '@base-ui/react/dialog';
import { Popup } from './controls/Popup.tsx';
import {
  RT,
  renderRange,
  measureRender,
  masterBytes,
  renderPresets,
  type RenderPresetName,
  type RenderProgress,
  type RenderState,
} from '../runtime.ts';
import { barT, tBar, DUR, fmt, SECTIONS } from '../model/song.ts';
import type { Clip } from '../model/types.ts';
import { ratioLabel } from '../model/project.ts';

/** 3 h 05 min · 12 min · 40 s */
const fmtDur = (s: number) => {
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, '0')} min`;
  if (s >= 90) return `${Math.round(s / 60)} min`;
  return `${Math.max(1, Math.round(s))} s`;
};

/* the last range and quality you rendered with, remembered across sessions */
const LAST_KEY = 'wyhi-studio3-render';
function lastChoice(): { range: string; quality: RenderPresetName } {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
    if (v && typeof v === 'object' && 'range' in v && 'quality' in v) {
      const { range, quality } = v as { range: unknown; quality: unknown };
      if (typeof range === 'string' && (quality === 'draft' || quality === 'final' || quality === 'master'))
        return { range, quality };
    }
  } catch {
    /* fall through */
  }
  return { range: 'song', quality: 'draft' };
}
const rememberChoice = (range: string, quality: RenderPresetName) =>
  localStorage.setItem(LAST_KEY, JSON.stringify({ range, quality }));

/** the chosen range in seconds, clipped to the song */
function rangeSeconds(range: string, selectedClip: Clip | undefined): [t0: number, t1: number] {
  if (range === 'song') return [0, DUR];
  if (range === 'clip' && selectedClip)
    return [Math.max(0, barT(selectedClip.start)), Math.min(DUR, barT(selectedClip.end))];
  const s = SECTIONS[+range.slice(1)];
  return [Math.max(0, barT(s[0])), Math.min(DUR, barT(s[1]))];
}

/* the Render movie dialog: range, quality, file name, time estimate, progress */
export function RenderSheet({ onClose }: { onClose: () => void }) {
  const project = useProject(p => p),
    selection = useStudio(s => s.selection);
  const selectedClip = selection.kind === 'clip' ? project.clips.find(c => c.id === selection.id) : undefined;
  /* 'song', 'clip' or 's<section index>' */
  const ranges: Record<string, string> = {
    song: 'Whole song',
    ...(selectedClip ? { clip: 'Selected clip' } : {}),
    ...Object.fromEntries(SECTIONS.map(([a, , n], k) => ['s' + k, `${n} (${fmt(barT(Math.max(a, tBar(0))))})`])),
  };
  const last = lastChoice();
  const [range, setRange] = useState(last.range in ranges ? last.range : 'song'),
    [quality, setQuality] = useState<RenderPresetName>(last.quality),
    [name, setName] = useState(project.variant === 'experts' ? 'Experts Only' : 'Where Your Heart Is');
  const [progress, setProgress] = useState<RenderProgress | null>(null),
    [result, setResult] = useState<RenderState | null>(null),
    /* measured seconds per frame, per quality */
    [perFrame, setPerFrame] = useState<Partial<Record<RenderPresetName, number>>>({}),
    [measuring, setMeasuring] = useState(false);
  const [t0, t1] = rangeSeconds(range, selectedClip),
    presets = renderPresets(project.format),
    preset = presets[quality],
    frames = Math.round((t1 - t0) * preset.fps),
    isMaster = 'output' in preset && preset.output === 'prores',
    secondsPerFrame = perFrame[quality];
  /* the time estimate measures two real frames on this computer; it runs by itself for each quality you pick */
  const measure = async (q: RenderPresetName) => {
    setMeasuring(true);
    const seconds = await measureRender(presets[q], (t0 + t1) / 2);
    if (seconds != null) setPerFrame(m => ({ ...m, [q]: seconds }));
    setMeasuring(false);
  };
  const pickQuality = (q: RenderPresetName) => {
    setQuality(q);
    rememberChoice(range, q);
    if (perFrame[q] == null && !measuring) void measure(q);
  };
  const pickRange = (r: string) => {
    setRange(r);
    rememberChoice(r, quality);
  };
  /* measure the starting quality once, when the sheet opens (an Effect Event reads the current quality) */
  const measureOnOpen = useEffectEvent(() => void measure(quality));
  useEffect(() => {
    const timer = setTimeout(() => measureOnOpen(), 150);
    return () => clearTimeout(timer);
  }, []);
  const start = async () => {
    setResult(null);
    setProgress({ done: 0, total: frames });
    const fileName = `${name} ${quality}`.replace(/[^A-Za-z0-9 _.-]/g, '');
    const state = await renderRange(t0, t1, { ...preset, name: fileName }, setProgress);
    setResult(state);
    setProgress(null);
  };
  const busy = !!progress;
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Render movie</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            {ratioLabel(project.format)} · {preset.w}×{preset.h}. Rendered here and saved with the song into the
            “renders” folder.
          </Dialog.Description>
          <div className="row">
            <div className="lab static">Range</div>
            <div className="ctl">
              <Popup value={range} options={ranges} onChange={pickRange} />
            </div>
          </div>
          <div className="row">
            <div className="lab static">Quality</div>
            <div className="ctl">
              <Popup
                value={quality}
                options={
                  Object.fromEntries(Object.entries(presets).map(([k, v]) => [k, v.label])) as Record<
                    RenderPresetName,
                    string
                  >
                }
                onChange={pickQuality}
              />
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
          {isMaster && (
            <div className="kv">
              <span>Disk space</span>
              <b>
                ProRes master ≈ {(masterBytes(frames, preset.w, preset.h) / 1e9).toFixed(1)} GB, plus a smaller MP4 copy
              </b>
            </div>
          )}
          <div className="kv">
            <span>Render time</span>
            <b>
              {secondsPerFrame != null ? (
                `≈ ${fmtDur(secondsPerFrame * frames)} (${secondsPerFrame.toFixed(2)} s a frame on this computer)`
              ) : (
                <button className="tb" disabled={busy || measuring} onClick={() => void measure(quality)}>
                  {measuring ? 'Measuring…' : 'Measure'}
                </button>
              )}
            </b>
          </div>
          {progress && (
            <>
              <div className="progress">
                <i style={{ width: (100 * progress.done) / Math.max(1, progress.total) + '%' }} />
              </div>
              <div className="kv">
                <span>
                  {progress.encoding
                    ? isMaster
                      ? 'Finishing the master and making the MP4 copy…'
                      : 'Encoding MP4…'
                    : `Frame ${progress.done} of ${progress.total}`}
                </span>
                <b>{progress.left != null ? `~${fmtDur(progress.left)} left` : ''}</b>
              </div>
            </>
          )}
          {result && (
            <div className="kv" style={{ color: result.status === 'done' ? 'var(--green)' : 'var(--red)' }}>
              <span>{result.status === 'done' ? 'Done' : result.status}</span>
              <b style={{ fontSize: 10.5 }}>
                {result.file || ''}
                {result.delivery ? ' · ' + result.delivery : ''}
              </b>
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
