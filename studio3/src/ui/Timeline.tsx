import React, { useEffect, useRef, useState, useLayoutEffect, type PointerEvent as ReactPointerEvent } from 'react';
import {
  useStudio,
  usePlay,
  useProject,
  studio,
  playState,
  currentProject,
  findKey,
  type KeyDragBase,
  type StudioState,
} from '../store.ts';
import { RT, setPlaying, seek } from '../runtime.ts';
import { Segmented, Popup, ContextMenu, MenuButton, type MenuEntry } from './controls.tsx';
import { BAR_START, BAR_END, SECTIONS, barT, tBar, snapBar, fmtBar, fmt, DUR, clamp } from '../model/song.ts';
import {
  ELEMENTS,
  paramSpec,
  EMITTER_PRESET_LABELS,
  MOTION_PARAMS,
  SCENE_GROUPS,
  LOOK_GROUPS,
  type EmitterPreset,
} from '../model/project.ts';
import { evalKeys, type EasePreset } from '../model/ease.ts';
import { tearShare } from '../model/derive.ts';
import type { Anim, Clip, Emitter, Key, MediaItem, NumSpec, ParamSpec, Project, Selection } from '../model/types.ts';

/** a number → number mapping: X (bar → px), B (px → bar), snap (bar → snapped bar), value → y */
type NumFn = (v: number) => number;
/** where the pointer is (DOM and React pointer / mouse events) */
interface ClientPoint {
  clientX: number;
  clientY: number;
}
type OpenMenu = (x: number, y: number, ids: string[], target: string) => void;
/** a rubber-band selection in lane coordinates */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const PAD = 12;
const LANE = { ruler: 28, clips: 70, audio: 52, ovRow: 17, graph: 132, air: 108, em: 26 };
const ORDER = [...MOTION_PARAMS, ...SCENE_GROUPS.flatMap(g => g[1]), ...LOOK_GROUPS.flatMap(g => g[1])].map(p => p.key);
const orderOf = (k: string) => (ORDER.includes(k) ? ORDER.indexOf(k) : 1000);
/* only number parameters have a step and a unit */
const fmtV = (v: number, spec: ParamSpec | null | undefined) =>
  (spec && spec.type === 'num' && spec.step >= 1 ? Math.round(v) : (Math.round(v * 100) / 100).toString()) +
  (spec && spec.type === 'num' && spec.unit ? ' ' + spec.unit : '');
const labelFor = (P: Pick<Project, 'emitters'>, k: string) => {
  const s = paramSpec(k);
  if (!s) return k;
  if (k.startsWith('em:')) {
    const e = P.emitters.find(x => x.id === k.slice(3).split('.')[0]);
    return `${e ? e.name : 'Emitter'} · ${s.label}`;
  }
  return s.label;
};
/* key menu items (shared by graph, air and overview lanes) */
const keyMenu = (ids: string[], target: string): MenuEntry[] => {
  const S = () => studio(),
    vc = studio().valueClipboard,
    tk = target ? findKey(currentProject(), target) : null,
    vSpec = vc ? paramSpec(vc.path) : null;
  return [
    {
      label: tk ? `Copy value (${fmtV(tk.k.v, paramSpec(tk.path))})` : 'Copy value',
      shortcut: 'Ctrl+Alt+C',
      disabled: !tk,
      onClick: () => S().copyKeyValue(target),
    },
    {
      label: vc
        ? `Paste value (${fmtV(vc.v, vSpec)}) onto ${ids.length > 1 ? ids.length + ' keys' : 'this key'}`
        : 'Paste value',
      shortcut: 'Ctrl+Alt+V',
      disabled: !vc,
      onClick: () => S().pasteKeyValue(ids, 'value'),
    },
    { label: 'Paste ease only', disabled: !vc, onClick: () => S().pasteKeyValue(ids, 'ease') },
    { label: 'Paste value + ease', disabled: !vc, onClick: () => S().pasteKeyValue(ids, 'both') },
    '-',
    { label: 'Easy Ease', shortcut: 'F9', onClick: () => S().setKeysEase(ids, 'easy') },
    { label: 'Ease In', shortcut: '⇧F9', onClick: () => S().setKeysEase(ids, 'in') },
    { label: 'Ease Out', shortcut: '⌃⇧F9', onClick: () => S().setKeysEase(ids, 'out') },
    { label: 'Smooth', onClick: () => S().setKeysEase(ids, 'smooth') },
    { label: 'Linear', onClick: () => S().setKeysEase(ids, 'linear') },
    { label: 'Hold', onClick: () => S().setKeysEase(ids, 'hold') },
    '-',
    { label: 'Copy keyframes', shortcut: 'Ctrl+C', onClick: () => S().copyKeys(ids) },
    { label: 'Paste keyframes at playhead', shortcut: 'Ctrl+V', onClick: () => S().pasteKeys(playState().t) },
    '-',
    {
      label: `Delete ${ids.length > 1 ? ids.length + ' keys' : 'key'}`,
      shortcut: 'Del',
      danger: true,
      onClick: () => S().deleteKeys(ids),
    },
  ];
};
/* drag a set of keys: time from dx, value from dy (only keys of valPath); Shift locks the axis, Alt disables snapping */
function startKeyDrag(
  e: ClientPoint,
  ids: string[],
  valPath: string | null,
  X: NumFn,
  vpp: number,
  onEnd?: () => void,
) {
  const p = currentProject(),
    base: KeyDragBase[] = [];
  for (const path in p.anim)
    for (const k of p.anim[path]) if (ids.includes(k.id)) base.push({ id: k.id, t: k.t, v: k.v });
  const x0 = e.clientX,
    y0 = e.clientY,
    ppb = X(1) - X(0),
    tag = 'kd' + x0 + y0;
  const mv = (ev: PointerEvent) => {
    let dx = ev.clientX - x0,
      dy = ev.clientY - y0;
    if (ev.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    const S = studio();
    S.dragKeys(base, dx / ppb, vpp ? -dy * vpp : 0, valPath, tag, ev.altKey ? 'off' : null);
    /* live readout of the key under the pointer: parameter, bar, value and the change since the drag started */
    const f = findKey(currentProject(), base[0].id);
    if (f) {
      const spec = paramSpec(f.path),
        dT = f.k.t - base[0].t,
        dV = f.k.v - base[0].v;
      S.setDrag({
        x: ev.clientX,
        y: ev.clientY,
        title: `${spec ? spec.label : f.path}${base.length > 1 ? ` + ${base.length - 1} more` : ''}`,
        text: `bar ${fmtBar(f.k.t)} · ${fmtV(f.k.v, spec)}`,
        delta: `Δ ${dT >= 0 ? '+' : ''}${(dT * 4).toFixed(2)} beats${Math.abs(dV) > 1e-9 ? ` · ${dV >= 0 ? '+' : ''}${fmtV(dV, spec)}` : ''}`,
      });
    }
  };
  const up = () => {
    window.removeEventListener('pointermove', mv);
    window.removeEventListener('pointerup', up);
    studio().setDrag(null);
    if (onEnd) onEnd();
  };
  window.addEventListener('pointermove', mv);
  window.addEventListener('pointerup', up);
}
/* the canvas a lane draws on, sized to the full timeline width */
function prepCanvas(c: HTMLCanvasElement, total: number, H: number) {
  const dpr = devicePixelRatio || 1,
    w = Math.round(total * dpr),
    h = Math.round(H * dpr);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
    c.style.width = total + 'px';
    c.style.height = H + 'px';
  }
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, total, H);
  return x;
}
function strokeFn(x: CanvasRenderingContext2D, X: NumFn, B: NumFn, f: NumFn, y: NumFn) {
  x.beginPath();
  for (let px = X(BAR_START); px <= X(BAR_END); px += 2) {
    const yy = y(f(B(px)));
    if (px === X(BAR_START)) x.moveTo(px, yy);
    else x.lineTo(px, yy);
  }
  x.stroke();
}

export default function Timeline() {
  const P = useProject(p => p),
    media = useStudio(s => s.media),
    view = useStudio(s => s.view),
    setView = useStudio(s => s.setView);
  const sel = useStudio(s => s.selection),
    select = useStudio(s => s.select),
    focus = useStudio(s => s.focusParam),
    setFocus = useStudio(s => s.setFocusParam);
  const body = useRef<HTMLDivElement>(null),
    [w, setW] = useState(1000),
    [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);
  useLayoutEffect(() => {
    if (!body.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(body.current);
    return () => ro.disconnect();
  }, []);
  const fit = (w - 2 * PAD) / (BAR_END - BAR_START),
    ppb = view.pxPerBar > 0 ? Math.max(fit, view.pxPerBar) : fit;
  const X = (b: number) => PAD + (b - BAR_START) * ppb,
    B = (x: number) => (x - PAD) / ppb + BAR_START,
    total = X(BAR_END) + PAD;
  const snap = (b: number) => snapBar(b, view.snap);
  /* playhead follows time without re-rendering React */
  const ph = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      usePlay.subscribe(s => {
        if (!ph.current) return;
        const x = PAD + (tBar(s.t) - BAR_START) * ppb;
        ph.current.style.left = x + 'px';
        if (s.playing && body.current) {
          const b = body.current;
          if (x > b.scrollLeft + b.clientWidth - 60 || x < b.scrollLeft) b.scrollLeft = x - 80;
        }
      }),
    [ppb],
  );
  useEffect(() => {
    if (ph.current) ph.current.style.left = X(tBar(playState().t)) + 'px';
  });
  /* scrub on the ruler: pauses while dragging, resumes on release */
  const scrub = useRef<{ was: boolean } | null>(null);
  const xAt = (e: ClientPoint) => {
    if (!body.current) throw new Error('The timeline is not mounted.');
    const r = body.current.getBoundingClientRect();
    return e.clientX - r.left + body.current.scrollLeft;
  };
  const rulerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const was = playState().playing;
    if (was) setPlaying(false);
    scrub.current = { was };
    seek(barT(B(xAt(e))));
  };
  const rulerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrub.current) seek(clamp(barT(B(xAt(e))), 0, DUR - 0.01));
  };
  const rulerUp = () => {
    if (scrub.current && scrub.current.was) setPlaying(true);
    scrub.current = null;
  };
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setView({ pxPerBar: clamp(ppb * (e.deltaY < 0 ? 1.2 : 1 / 1.2), fit, 220) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ppb, fit, setView]);
  const animated = Object.keys(P.anim)
    .filter(k => paramSpec(k))
    .sort((a, b) => orderOf(a) - orderOf(b));
  const focusPath = paramSpec(focus) ? focus : animated[0] || 'motion.rotY';
  const tlh = view.tlh || 340;
  const selIds = sel.kind === 'key' ? sel.ids : NO_KEYS;
  const openMenu: OpenMenu = (x, y, ids, target) => setMenu({ x, y, items: keyMenu(ids, target) });
  const openItems = (x: number, y: number, items: MenuEntry[]) => setMenu({ x, y, items });
  const drag = useStudio(s => s.drag);
  const resizeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const mv = (ev: PointerEvent) => setView({ tlh: clamp(tlh - (ev.clientY - y0), 200, 720) });
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  return (
    <div className="timeline">
      <div className="resize-y" onPointerDown={resizeDown} />
      <div className="tl-bar">
        <Segmented
          small
          value={view.snap}
          options={{ beat: 'Snap beat', bar: 'Snap bar', off: 'Free' }}
          onChange={v => setView({ snap: v })}
        />
        <button
          className="tb"
          title="Split the clip at the playhead (B)"
          onClick={() => studio().splitAt(playState().t)}
        >
          Split
        </button>
        <button
          className={'tb' + (view.blade ? ' on' : '')}
          title="Cut tool (C): click a clip to split it there · Esc leaves the tool · Alt-click cuts without it"
          onClick={() => setView({ blade: !view.blade })}
        >
          ✂ Cut
        </button>
        <AddEmitter />
        {selIds.length > 0 && (
          <div className="keybar">
            <span className="cnt">
              {selIds.length} {selIds.length > 1 ? 'keys' : 'key'}
            </span>
            <div className="seg small">
              {(
                [
                  ['easy', 'Easy ease', 'F9'],
                  ['in', 'In', '⇧F9'],
                  ['out', 'Out', '⌃⇧F9'],
                  ['linear', 'Linear', ''],
                  ['hold', 'Hold', ''],
                ] satisfies [EasePreset | 'hold', string, string][]
              ).map(([k, l, sc]) => (
                <button
                  key={k}
                  title={`${l}${sc ? ' (' + sc + ')' : ''}`}
                  onClick={() => studio().setKeysEase(selIds, k)}
                >
                  {l}
                </button>
              ))}
            </div>
            <button className="tb" title="Copy keys (Ctrl+C)" onClick={() => studio().copyKeys(selIds)}>
              Copy
            </button>
            <button className="tb" title="Delete keys (Del)" onClick={() => studio().deleteKeys(selIds)}>
              Delete
            </button>
          </div>
        )}
        {drag && (
          <div className="dragread">
            <b>{drag.title}</b>
            <span>{drag.text}</span>
            <em>{drag.delta}</em>
          </div>
        )}
        <span className="spacer" />
        <span className="dim">Graph</span>
        <div style={{ width: 220 }}>
          <Popup
            value={focusPath}
            options={Object.fromEntries(
              [...new Set([focusPath, ...animated])].map(k => [
                k,
                labelFor(P, k) + (P.anim[k] ? ` · ${P.anim[k].length} keys` : ''),
              ]),
            )}
            onChange={setFocus}
          />
        </div>
        <span className="dim" style={{ marginLeft: 8 }}>
          Zoom
        </span>
        <input
          type="range"
          min="0"
          max="1"
          step=".01"
          value={Math.log(ppb / fit) / Math.log(220 / fit)}
          onChange={e => setView({ pxPerBar: fit * Math.pow(220 / fit, +e.target.value) })}
          style={{ width: 110, accentColor: 'var(--blue)' }}
        />
      </div>
      <div className="tl-body" ref={body}>
        <div className="tl-inner" style={{ width: total }}>
          <Ruler X={X} total={total} ppb={ppb} onDown={rulerDown} onMove={rulerMove} onUp={rulerUp} />
          <ClipsLane
            clips={P.clips}
            media={media}
            X={X}
            B={B}
            snap={snap}
            sel={sel}
            select={select}
            blade={!!view.blade}
            openItems={openItems}
          />
          <AudioLane X={X} B={B} total={total} onDown={rulerDown} onMove={rulerMove} onUp={rulerUp} />
          <OverviewLane
            anim={P.anim}
            emitters={P.emitters}
            paths={animated}
            X={X}
            total={total}
            selIds={selIds}
            focus={focusPath}
            openMenu={openMenu}
          />
          <GraphLane
            key={focusPath}
            keys={P.anim[focusPath]}
            emitters={P.emitters}
            path={focusPath}
            X={X}
            B={B}
            total={total}
            selIds={selIds}
            openMenu={openMenu}
          />
          <AirLane
            anim={P.anim}
            clips={P.clips}
            grip={P.scene.grip}
            wind={P.scene.wind}
            faceCam={P.scene.faceCam}
            windDir={P.scene.windDir}
            windElev={P.scene.windElev}
            X={X}
            B={B}
            total={total}
            selIds={selIds}
            openMenu={openMenu}
          />
          {P.emitters.map(e => (
            <EmitterLane key={e.id} e={e} X={X} snap={snap} sel={sel} select={select} />
          ))}
          {!P.emitters.length && (
            <div className="lane" style={{ height: LANE.em }}>
              <div className="lane-name">
                <span>Emitters — add one from the Library or “Add emitter”</span>
              </div>
            </div>
          )}
          <div className="playhead" ref={ph} />
        </div>
      </div>
      {drag && (
        <div className="dragtip" style={{ left: drag.x + 16, top: drag.y - 30 }}>
          {drag.text}
        </div>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}
function AddEmitter() {
  const add = useStudio(s => s.addEmitter);
  return (
    <MenuButton
      label="＋ Add emitter"
      items={(Object.entries(EMITTER_PRESET_LABELS) as [EmitterPreset, string][]).map(([k, v]) => ({
        label: v,
        onClick: () => add(k, playState().t),
      }))}
    />
  );
}
function Ruler({
  X,
  total,
  ppb,
  onDown,
  onMove,
  onUp,
}: {
  X: NumFn;
  total: number;
  ppb: number;
  onDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onUp: () => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!cv.current) return;
    const x = prepCanvas(cv.current, total, LANE.ruler);
    x.font = '500 10px -apple-system, "Segoe UI", sans-serif';
    SECTIONS.forEach(([a, b, n], k) => {
      x.fillStyle = /Drop/.test(n)
        ? 'rgba(255,69,58,.16)'
        : /Gap/.test(n)
          ? 'rgba(255,255,255,.14)'
          : /Build/.test(n)
            ? 'rgba(255,159,10,.14)'
            : k % 2
              ? 'rgba(255,255,255,.03)'
              : 'rgba(255,255,255,0)';
      x.fillRect(X(a), 0, X(b) - X(a), LANE.ruler);
      if (X(b) - X(a) > 46) {
        x.fillStyle = 'rgba(235,235,245,.55)';
        x.fillText(n, X(a) + 5, 11);
      }
    });
    const every = ppb > 60 ? 1 : ppb > 24 ? 2 : ppb > 12 ? 4 : 8;
    for (let b = 0; b <= BAR_END; b++) {
      const px = X(b),
        major = b % every === 0;
      x.fillStyle = major ? 'rgba(235,235,245,.45)' : 'rgba(235,235,245,.16)';
      x.fillRect(px, major ? 16 : 21, 1, major ? 12 : 7);
      if (major) {
        x.fillStyle = 'rgba(235,235,245,.5)';
        x.fillText(String(b + 1), px + 3, 25);
      }
      if (ppb > 40)
        for (let q = 1; q < 4; q++) {
          x.fillStyle = 'rgba(235,235,245,.12)';
          x.fillRect(px + (q * ppb) / 4, 24, 1, 4);
        }
    }
  }, [X, total, ppb]);
  return (
    <div className="ruler" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
      <canvas ref={cv} />
    </div>
  );
}
/* pointer drag helper with capture. begin() runs at pointer-down; its result (the start state) is passed to onMove/onEnd */
function dragH<S>(
  begin: (e: ReactPointerEvent<HTMLElement>) => S,
  onMove: (dx: number, s0: S, ev: PointerEvent) => void,
  onEnd?: (dx: number, s0: S, ev: PointerEvent) => void,
) {
  return (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    const el = e.currentTarget,
      x0 = e.clientX,
      s0 = begin(e);
    const mv = (ev: PointerEvent) => onMove(ev.clientX - x0, s0, ev);
    const up = (ev: PointerEvent) => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      if (onEnd) onEnd(ev.clientX - x0, s0, ev);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
  };
}
function ClipsLane({
  clips,
  media,
  X,
  B,
  snap,
  sel,
  select,
  blade,
  openItems,
}: {
  clips: Clip[];
  media: MediaItem[];
  X: NumFn;
  B: NumFn;
  snap: NumFn;
  sel: Selection;
  select: StudioState['select'];
  /** cut tool on: clicking a clip splits it at the pointer */
  blade: boolean;
  openItems: (x: number, y: number, items: MenuEntry[]) => void;
}) {
  const moveBoundary = useStudio(s => s.moveBoundary),
    assign = useStudio(s => s.assignSubject),
    setView = useStudio(s => s.setView);
  const [over, setOver] = useState<string | null>(null),
    [bladeX, setBladeX] = useState<number | null>(null),
    lane = useRef<HTMLDivElement>(null);
  /** the bar under the pointer */
  const barAt = (e: ClientPoint) => {
    const r = lane.current?.getBoundingClientRect();
    return r ? B(e.clientX - r.left) : 0;
  };
  const cutAt = (bar: number) => studio().splitAt(barT(bar)); // splitAt snaps to the grid
  const clipMenu = (e: ClientPoint, c: Clip): MenuEntry[] => {
    const bar = barAt(e);
    return [
      { label: `Split here (bar ${fmtBar(snap(bar))})`, shortcut: 'Alt-click', onClick: () => cutAt(bar) },
      { label: 'Split at playhead', shortcut: 'B', onClick: () => studio().splitAt(playState().t) },
      '-',
      { label: 'Go to clip start', onClick: () => seek(barT(Math.max(c.start, -0.2)) + 0.01) },
      '-',
      {
        label: 'Delete clip (the one before takes its place)',
        shortcut: 'Del',
        danger: true,
        disabled: clips.length < 2,
        onClick: () => studio().deleteClip(c.id),
      },
    ];
  };
  return (
    <div
      ref={lane}
      className={'lane clips' + (blade ? ' blade' : '')}
      style={{ height: LANE.clips }}
      onPointerMove={e => setBladeX(blade || e.altKey ? X(snap(barAt(e))) : null)}
      onPointerLeave={() => setBladeX(null)}
    >
      <div className="lane-name">
        <span>Image</span>
      </div>
      {bladeX !== null && <div className="blade-line" style={{ left: bladeX }} />}
      {clips.map((c, k) => {
        const m = media.find(x => x.id === c.subject),
          kind = m ? m.type : 'element',
          left = X(c.start),
          width = X(Math.min(c.end, BAR_END)) - left;
        const trW = c.trans.kind !== 'none' || k > 0 ? (c.trans.beats / 4) * (X(1) - X(0)) : 0,
          trL = -(c.trans.lead / 4) * (X(1) - X(0));
        return (
          <div
            key={c.id}
            className={`clip ${kind}` + (sel.kind === 'clip' && sel.id === c.id ? ' on' : '')}
            style={{
              left,
              width: Math.max(2, width - 1),
              outline: over === c.id ? '2px solid var(--blue)' : undefined,
            }}
            onPointerDown={e => {
              if (e.button !== 0) return;
              if (blade || e.altKey) {
                cutAt(barAt(e));
                return;
              }
              select('clip', c.id);
              setView({ inspector: 'selection' });
            }}
            onDoubleClick={() => {
              if (!blade) seek(barT(Math.max(c.start, -0.2)) + 0.01);
            }}
            onContextMenu={e => {
              e.preventDefault();
              select('clip', c.id);
              openItems(e.clientX, e.clientY, clipMenu(e, c));
            }}
            onDragOver={e => {
              e.preventDefault();
              setOver(c.id);
            }}
            onDragLeave={() => setOver(null)}
            onDrop={e => {
              e.preventDefault();
              setOver(null);
              const id = e.dataTransfer.getData('text/x-subject');
              if (id) {
                assign(c.id, id);
                select('clip', c.id);
              }
            }}
            title={`${(m && m.label) || ELEMENTS[c.subject] || c.subject} · transition ${c.trans.kind} · ${c.camera} · ${c.look}`}
          >
            {m && m.type === 'photo' && <div className="thumb" style={{ backgroundImage: `url(/${m.src})` }} />}
            {trW > 0 && <div className="tr" style={{ left: Math.max(0, trL), width: trW + Math.min(0, trL) }} />}
            <div className="cl">{(m && m.label) || ELEMENTS[c.subject] || c.subject}</div>
            <div className="cs">
              {c.trans.kind !== 'none' ? '◆ ' + c.trans.kind + ' · ' : ''}
              {c.camera} · {c.look}
            </div>
          </div>
        );
      })}
      {clips.slice(1).map((c, i) => (
        <div
          key={'e' + c.id}
          className="edge"
          style={{ left: X(c.start) }}
          title="Drag to move the cut (Alt: no snapping)"
          onPointerDown={dragH(
            () => c.start,
            (dx, start, ev) => {
              const raw = start + dx / (X(1) - X(0));
              moveBoundary(i + 1, ev.altKey ? raw : snap(raw), 'edge' + (i + 1));
              const now = currentProject().clips[i + 1]?.start ?? raw,
                d = (now - start) * 4;
              studio().setDrag({
                x: ev.clientX,
                y: ev.clientY,
                title: 'Cut',
                text: `bar ${fmtBar(now)} · ${fmt(barT(now))}`,
                delta: `Δ ${d >= 0 ? '+' : ''}${d.toFixed(2)} beats`,
              });
            },
            () => studio().setDrag(null),
          )}
        />
      ))}
    </div>
  );
}
/* ---------- the song's waveform: decoded once into min/max peaks ---------- */
const PEAK_HZ = 200;
let peaksP: Promise<Float32Array> | null = null;
/** min/max pairs, PEAK_HZ per second of the song (the same file the player uses) */
function loadPeaks(): Promise<Float32Array> {
  peaksP ??= (async () => {
    const res = await fetch('/assets/track.m4a');
    if (!res.ok) throw new Error('the song file is missing');
    const song = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await res.arrayBuffer());
    const n = Math.ceil(song.duration * PEAK_HZ),
      out = new Float32Array(n * 2),
      step = song.sampleRate / PEAK_HZ,
      chans = Array.from({ length: song.numberOfChannels }, (_, c) => song.getChannelData(c));
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * step),
        b = Math.min(song.length, Math.floor((i + 1) * step));
      let lo = 0,
        hi = 0;
      for (const d of chans)
        for (let s = a; s < b; s++) {
          const v = d[s];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      out[2 * i] = lo;
      out[2 * i + 1] = hi;
    }
    return out;
  })();
  return peaksP;
}
/* the audio track: the song's waveform on the same time axis as the clips; drag on it to scrub */
function AudioLane({
  X,
  B,
  total,
  onDown,
  onMove,
  onUp,
}: {
  X: NumFn;
  B: NumFn;
  total: number;
  onDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onUp: () => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null),
    [peaks, setPeaks] = useState<Float32Array | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadPeaks().then(
      p => {
        if (live) setPeaks(p);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!cv.current) return;
    const H = LANE.audio,
      x = prepCanvas(cv.current, total, H),
      mid = H / 2 + 5,
      amp = H / 2 - 9;
    x.fillStyle = 'rgba(255,255,255,.07)';
    x.fillRect(X(BAR_START), mid, X(BAR_END) - X(BAR_START), 1);
    if (!peaks) return;
    const n = peaks.length / 2;
    x.fillStyle = 'rgba(100,180,255,.65)';
    for (let px = Math.floor(X(BAR_START)); px < X(BAR_END); px++) {
      const ia = clamp(Math.floor(barT(B(px)) * PEAK_HZ), 0, n - 1),
        ib = clamp(Math.ceil(barT(B(px + 1)) * PEAK_HZ), ia + 1, n);
      let lo = 0,
        hi = 0;
      for (let i = ia; i < ib; i++) {
        if (peaks[2 * i] < lo) lo = peaks[2 * i];
        if (peaks[2 * i + 1] > hi) hi = peaks[2 * i + 1];
      }
      x.fillRect(px, mid - hi * amp, 1, Math.max(1, (hi - lo) * amp));
    }
  }, [X, B, total, peaks]);
  return (
    <div
      className="lane audio"
      style={{ height: LANE.audio }}
      title="The song · drag to scrub"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
    >
      <div className="lane-name">
        <span>{failed ? 'Audio · could not load the song' : peaks ? 'Audio' : 'Audio · loading…'}</span>
      </div>
      <canvas ref={cv} />
    </div>
  );
}
/* ---------- every animated parameter at a glance; click a row to edit its curve ---------- */
function OverviewLane({
  anim,
  emitters,
  paths,
  X,
  total,
  selIds,
  focus,
  openMenu,
}: {
  anim: Anim;
  emitters: Emitter[];
  paths: string[];
  X: NumFn;
  total: number;
  selIds: string[];
  focus: string;
  openMenu: OpenMenu;
}) {
  const selectKeys = useStudio(s => s.selectKeys),
    setFocus = useStudio(s => s.setFocusParam),
    R = LANE.ovRow;
  if (!paths.length)
    return (
      <div className="lane" style={{ height: 24 }}>
        <div className="lane-name">
          <span>Animation — click ◇ next to any setting in the Inspector to animate it</span>
        </div>
      </div>
    );
  return (
    <div className="lane ov" style={{ height: paths.length * R + 22 }}>
      <div className="lane-name">
        <span>Animation · {paths.length} parameters</span>
      </div>
      {paths.map((p, r) => (
        <div
          key={p}
          className={'ovrow' + (p === focus ? ' on' : '')}
          style={{ top: 18 + r * R, height: R, width: total }}
          onPointerDown={() => setFocus(p)}
        >
          <div className="ovname">
            <span>{labelFor({ emitters }, p)}</span>
          </div>
          {anim[p].map(k => (
            <div
              key={k.id}
              className={'ovkey' + (selIds.includes(k.id) ? ' on' : '')}
              style={{ left: X(k.t) }}
              title={`${labelFor({ emitters }, p)} · bar ${fmtBar(k.t)} · ${fmtV(k.v, paramSpec(p))}`}
              onPointerDown={e => {
                if (e.button !== 0) return;
                e.stopPropagation();
                const add = e.shiftKey || e.ctrlKey || e.metaKey,
                  ids = selIds.includes(k.id) && !add ? selIds : add ? [...new Set([...selIds, k.id])] : [k.id];
                selectKeys(ids, p);
                startKeyDrag(e, ids, null, X, 0);
              }}
              onDoubleClick={() => seek(barT(k.t))}
              onContextMenu={e => {
                e.preventDefault();
                const ids = selIds.includes(k.id) ? selIds : [k.id];
                selectKeys(ids, p);
                openMenu(e.clientX, e.clientY, ids, k.id);
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
/* ---------- graph editor: value curve of one parameter ---------- */
const GRAPH_TOP = 22,
  GRAPH_BOT = 10;
const graphY = (lo: number, hi: number) => (v: number) =>
  GRAPH_TOP + (1 - (v - lo) / (hi - lo || 1)) * (LANE.graph - GRAPH_TOP - GRAPH_BOT);
function autoRange(keys: Key[], staticV: number | undefined, spec: NumSpec | null | undefined): [number, number] {
  const vals = keys.length ? keys.map(k => k.v) : [staticV ?? (spec ? spec.def : 0)];
  let lo = Math.min(...vals),
    hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.2, spec ? (spec.max - spec.min) * 0.03 : 0.5);
  lo -= pad;
  hi += pad;
  if (spec) {
    lo = Math.max(lo, spec.min - pad * 0.25);
    hi = Math.min(hi, spec.max + pad * 0.25);
  }
  return [lo, hi];
}
function GraphLane({
  keys: keysIn,
  emitters,
  path,
  X,
  B,
  total,
  selIds,
  openMenu,
}: {
  keys: Key[] | undefined;
  emitters: Emitter[];
  path: string;
  X: NumFn;
  B: NumFn;
  total: number;
  selIds: string[];
  openMenu: OpenMenu;
}) {
  const H = LANE.graph,
    TOP = 22,
    BOT = 10,
    spec = paramSpec(path),
    keys = keysIn || NO_KEYS;
  const selectKeys = useStudio(s => s.selectKeys),
    addKeyAt = useStudio(s => s.addKeyAt),
    setKeyFields = useStudio(s => s.setKeyFields);
  const staticV = useStudio(s => Number(s.valueAt(path, 0)));
  const [frozen, setFrozen] = useState<[number, number] | null>(null),
    [box, setBox] = useState<Box | null>(null);
  const cv = useRef<HTMLCanvasElement>(null),
    lane = useRef<HTMLDivElement>(null);
  const [lo, hi] = frozen || autoRange(keys, staticV, spec && spec.type === 'num' ? spec : null);
  const Y = graphY(lo, hi),
    V = (y: number) => lo + (1 - (y - TOP) / (H - TOP - BOT)) * (hi - lo);
  useEffect(() => {
    const yOf = graphY(lo, hi);
    if (!cv.current) return;
    const x = prepCanvas(cv.current, total, H);
    x.strokeStyle = 'rgba(255,255,255,.06)';
    x.lineWidth = 1;
    for (const f of [0, 0.5, 1]) {
      const y = TOP + f * (H - TOP - BOT);
      x.beginPath();
      x.moveTo(0, y);
      x.lineTo(total, y);
      x.stroke();
    }
    if (!keys.length) {
      x.strokeStyle = 'rgba(255,214,10,.35)';
      x.setLineDash([4, 4]);
      x.beginPath();
      x.moveTo(0, yOf(staticV));
      x.lineTo(total, yOf(staticV));
      x.stroke();
      x.setLineDash([]);
      return;
    }
    x.strokeStyle = 'rgba(255,214,10,.9)';
    x.lineWidth = 1.6;
    strokeFn(x, X, B, b => evalKeys(keys, b), yOf);
    x.strokeStyle = 'rgba(10,132,255,.95)';
    x.lineWidth = 1;
    keys.forEach((k, i) => {
      if (!selIds.includes(k.id)) return;
      const y = yOf(k.v);
      if (i < keys.length - 1 && k.interp === 'ease') {
        x.beginPath();
        x.moveTo(X(k.t), y);
        x.lineTo(X(k.t) + k.o * (X(keys[i + 1].t) - X(k.t)), y);
        x.stroke();
      }
      if (i > 0 && keys[i - 1].interp === 'ease') {
        x.beginPath();
        x.moveTo(X(k.t), y);
        x.lineTo(X(k.t) - k.i * (X(k.t) - X(keys[i - 1].t)), y);
        x.stroke();
      }
    });
  }, [X, B, lo, hi, keys, total, selIds, staticV, H]);
  const local = (e: ClientPoint): [number, number] => {
    if (!lane.current) throw new Error('The graph lane is not mounted.');
    const r = lane.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const onKeyDown = (e: ReactPointerEvent<HTMLDivElement>, k: Key) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (add && selIds.includes(k.id)) {
      selectKeys([k.id], path, true);
      return;
    }
    const ids = selIds.includes(k.id) ? selIds : add ? [...selIds, k.id] : [k.id];
    selectKeys(ids, path);
    setFrozen([lo, hi]);
    startKeyDrag(e, ids, path, X, (hi - lo) / (H - TOP - BOT), () => setFrozen(null));
  };
  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>, k: Key, side: 'o' | 'i', other: Key) => {
    e.stopPropagation();
    const span = Math.abs(X(other.t) - X(k.t)) || 1,
      tag = 'infl' + k.id + side;
    const mv = (ev: PointerEvent) => {
      const [lx] = local(ev);
      const inf = clamp(Math.abs(lx - X(k.t)) / span, 0.01, 1);
      setKeyFields(k.id, side === 'o' ? { o: inf } : { i: inf }, tag);
      studio().setDrag({
        x: ev.clientX,
        y: ev.clientY,
        title: side === 'o' ? 'Ease out' : 'Ease in',
        text: Math.round(inf * 100) + '% influence',
        delta: 'how gently the value ' + (side === 'o' ? 'leaves' : 'arrives at') + ' this key',
      });
    };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      studio().setDrag(null);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  const onBgDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const [x0, y0] = local(e),
      add = e.shiftKey;
    let moved = false;
    const mv = (ev: PointerEvent) => {
      const [x1, y1] = local(ev);
      if (!moved && Math.hypot(x1 - x0, y1 - y0) < 4) return;
      moved = true;
      setBox({ x0, y0, x1, y1 });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      setBox(null);
      const [x1, y1] = local(ev);
      if (!moved) {
        if (!add) selectKeys([], null);
        seek(clamp(barT(B(x0)), 0, DUR - 0.01));
        return;
      }
      const ax = Math.min(x0, x1),
        bx = Math.max(x0, x1),
        ay = Math.min(y0, y1),
        by = Math.max(y0, y1);
      selectKeys(
        keys.filter(k => X(k.t) >= ax && X(k.t) <= bx && Y(k.v) >= ay && Y(k.v) <= by).map(k => k.id),
        path,
        add,
      );
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  if (!spec || !spec.anim)
    return (
      <div className="lane" style={{ height: 30 }}>
        <div className="lane-name">
          <span>Graph — this setting can’t be animated</span>
        </div>
      </div>
    );
  return (
    <div
      className="lane graph"
      ref={lane}
      style={{ height: H }}
      onPointerDown={onBgDown}
      onDoubleClick={e => {
        const [x, y] = local(e);
        addKeyAt(path, barT(B(x)), V(y));
      }}
    >
      <div className="lane-name">
        <span>
          {labelFor({ emitters }, path)} · {fmtV(lo, spec)} – {fmtV(hi, spec)} · double-click to add a key, drag to
          move, Shift locks axis, Alt skips snapping
        </span>
      </div>
      <canvas className="curve" ref={cv} />
      {keys.map((k, i) => {
        const on = selIds.includes(k.id);
        return (
          <React.Fragment key={k.id}>
            <div
              className={
                'key' + (on ? ' on' : '') + (k.interp === 'hold' ? ' hold' : k.interp === 'linear' ? ' lin' : '')
              }
              style={{ left: X(k.t), top: Y(k.v) }}
              title={`bar ${fmtBar(k.t)} · ${fmtV(k.v, spec)} · ${k.interp === 'ease' ? `ease ${Math.round(k.i * 100)}/${Math.round(k.o * 100)}%` : k.interp}`}
              onPointerDown={e => onKeyDown(e, k)}
              onDoubleClick={e => {
                e.stopPropagation();
                seek(barT(k.t));
              }}
              onContextMenu={e => {
                e.preventDefault();
                e.stopPropagation();
                const ids = on ? selIds : [k.id];
                selectKeys(ids, path);
                openMenu(e.clientX, e.clientY, ids, k.id);
              }}
            />
            {on && i < keys.length - 1 && k.interp === 'ease' && (
              <div
                className="hnd"
                style={{ left: X(k.t) + k.o * (X(keys[i + 1].t) - X(k.t)), top: Y(k.v) }}
                title={`Ease out ${Math.round(k.o * 100)}% — drag`}
                onPointerDown={e => onHandleDown(e, k, 'o', keys[i + 1])}
              />
            )}
            {on && i > 0 && keys[i - 1].interp === 'ease' && (
              <div
                className="hnd"
                style={{ left: X(k.t) - k.i * (X(k.t) - X(keys[i - 1].t)), top: Y(k.v) }}
                title={`Ease in ${Math.round(k.i * 100)}% — drag`}
                onPointerDown={e => onHandleDown(e, k, 'i', keys[i - 1])}
              />
            )}
          </React.Fragment>
        );
      })}
      {box && (
        <div
          className="boxsel"
          style={{
            left: Math.min(box.x0, box.x1),
            top: Math.min(box.y0, box.y1),
            width: Math.abs(box.x1 - box.x0),
            height: Math.abs(box.y1 - box.y0),
          }}
        />
      )}
    </div>
  );
}
/* ---------- air speed: measured speed vs fall-off (draggable) and wind (keys), red where particles tear off ---------- */
/* fixed mph scale of the air lane (module level: stable for effects) */
const AIR_TOP = 18,
  AIR_BOT = 8,
  AIR_MAX = 120;
const airY = (v: number) => AIR_TOP + (1 - clamp(v / AIR_MAX, 0, 1.05)) * (LANE.air - AIR_TOP - AIR_BOT);
const airV = (y: number) => clamp((1 - (y - AIR_TOP) / (LANE.air - AIR_TOP - AIR_BOT)) * AIR_MAX, 0, 150);
/* one shared empty list (stable for effects): no selected key ids, no keys */
const NO_KEYS: never[] = [];
function AirLane({
  anim,
  clips,
  grip,
  wind,
  faceCam,
  windDir,
  windElev,
  X,
  B,
  total,
  selIds,
  openMenu,
}: {
  anim: Anim;
  clips: Clip[];
  grip: number;
  wind: number;
  faceCam: boolean;
  windDir: number;
  windElev: number;
  X: NumFn;
  B: NumFn;
  total: number;
  selIds: string[];
  openMenu: OpenMenu;
}) {
  const H = LANE.air,
    TOP = AIR_TOP,
    BOT = AIR_BOT,
    MAXV = AIR_MAX,
    keys = anim.wind || NO_KEYS;
  const Y = airY,
    V = airV;
  const selectKeys = useStudio(s => s.selectKeys),
    addKeyAt = useStudio(s => s.addKeyAt),
    setParam = useStudio(s => s.setParam),
    gripVar = useProject(p => p.scene.gripVar);
  const cv = useRef<HTMLCanvasElement>(null),
    lane = useRef<HTMLDivElement>(null),
    [hover, setHover] = useState<{ x: number; y: number; near: boolean | null } | null>(null),
    [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const C = RT.C,
        sc = C && C.P.scene;
      // wait until the compiled data matches exactly what this lane shows (compiles run once per frame)
      const ready =
        C &&
        sc &&
        C.P.anim === anim &&
        C.P.clips === clips &&
        sc.grip === grip &&
        sc.wind === wind &&
        sc.faceCam === faceCam &&
        sc.windDir === windDir &&
        sc.windElev === windElev;
      if (!ready) {
        raf = requestAnimationFrame(draw);
        return;
      }
      if (!cv.current) return;
      const yOf = airY,
        x = prepCanvas(cv.current, total, H),
        tAt = (px: number) => clamp(barT(B(px)), 0, DUR);
      x.strokeStyle = 'rgba(255,255,255,.05)';
      for (const v of [25, 50, 75, 100]) {
        x.beginPath();
        x.moveTo(0, yOf(v));
        x.lineTo(total, yOf(v));
        x.stroke();
      }
      for (let px = X(BAR_START); px <= X(BAR_END); px += 2) {
        const t = tAt(px),
          sp = C.speedAt(t),
          g = C.val('grip', t),
          wv = C.val('wind', t);
        x.fillStyle = 'rgba(100,210,255,.10)';
        x.fillRect(px, yOf(wv), 2, yOf(0) - yOf(wv));
        if (sp > g) {
          x.fillStyle = 'rgba(255,69,58,.35)';
          x.fillRect(px, yOf(sp), 2, yOf(g) - yOf(sp));
        }
      }
      x.lineWidth = 1.4;
      x.strokeStyle = 'rgba(100,210,255,.85)';
      strokeFn(x, X, B, b => C.val('wind', clamp(barT(b), 0, DUR)), yOf);
      x.strokeStyle = 'rgba(255,69,58,.9)';
      x.setLineDash([5, 4]);
      strokeFn(x, X, B, b => C.val('grip', clamp(barT(b), 0, DUR)), yOf);
      x.setLineDash([]);
      x.strokeStyle = 'rgba(242,242,247,.95)';
      strokeFn(x, X, B, b => C.speedAt(clamp(barT(b), 0, DUR)), yOf);
    };
    // while something is being dragged, redraw once the pointer pauses instead of on every pixel of movement
    const delay = studio().drag ? setTimeout(draw, 80) : 0;
    if (!delay) draw();
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(delay);
    };
  }, [anim, clips, grip, wind, faceCam, windDir, windElev, X, B, total, H]);
  const local = (e: ClientPoint): [number, number] => {
    if (!lane.current) throw new Error('The air lane is not mounted.');
    const r = lane.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const nearGrip = (x: number, y: number) => RT.C && Math.abs(y - Y(RT.C.val('grip', clamp(barT(B(x)), 0, DUR)))) < 7;
  const onBgDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const [x0, y0] = local(e),
      t0 = clamp(barT(B(x0)), 0, DUR - 0.01),
      add = e.shiftKey;
    if (nearGrip(x0, y0)) {
      // drag the fall-off line (sets the key at this time if fall-off is animated)
      const tag = 'grip' + x0;
      const mv = (ev: PointerEvent) => {
        const [, y1] = local(ev);
        const g = Math.round(V(y1));
        setParam('grip', g, t0, tag);
        studio().setDrag({
          x: ev.clientX,
          y: ev.clientY,
          title: 'Fall-off speed',
          text: g + ' mph',
          delta: 'particles tear off above this air speed',
        });
      };
      const up = () => {
        window.removeEventListener('pointermove', mv);
        window.removeEventListener('pointerup', up);
        studio().setDrag(null);
      };
      window.addEventListener('pointermove', mv);
      window.addEventListener('pointerup', up);
      return;
    }
    let moved = false;
    const mv = (ev: PointerEvent) => {
      const [x1, y1] = local(ev);
      if (!moved && Math.hypot(x1 - x0, y1 - y0) < 4) return;
      moved = true;
      setBox({ x0, y0, x1, y1 });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      setBox(null);
      const [x1, y1] = local(ev);
      if (!moved) {
        if (!add) selectKeys([], null);
        seek(t0);
        return;
      }
      const ax = Math.min(x0, x1),
        bx = Math.max(x0, x1),
        ay = Math.min(y0, y1),
        by = Math.max(y0, y1);
      selectKeys(
        keys.filter(k => X(k.t) >= ax && X(k.t) <= bx && Y(k.v) >= ay && Y(k.v) <= by).map(k => k.id),
        'wind',
        add,
      );
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.buttons) return;
    const [x, y] = local(e);
    setHover({ x, y, near: nearGrip(x, y) });
  };
  let tip: { x: number; text: string } | null = null;
  if (hover && RT.C) {
    const t = clamp(barT(B(hover.x)), 0, DUR),
      C = RT.C,
      sp = C.speedAt(t),
      g = C.val('grip', t),
      wv = C.val('wind', t),
      share = tearShare(sp, g, gripVar);
    tip = {
      x: hover.x,
      text: `${fmt(t)} · bar ${fmtBar(tBar(t))} — air ${Math.round(sp)} mph · fall-off ${Math.round(g)} · wind ${Math.round(wv)} · ${share > 0 ? Math.round(share * 100) + '% tearing off' : 'all holding'}`,
    };
  }
  return (
    <div
      className="lane air"
      ref={lane}
      style={{ height: H, cursor: hover && hover.near ? 'ns-resize' : 'default' }}
      onPointerDown={onBgDown}
      onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={e => {
        const [x, y] = local(e);
        if (!nearGrip(x, y)) addKeyAt('wind', barT(B(x)), Math.round(V(y)));
      }}
    >
      <div className="lane-name">
        <span>
          Air speed (white) · fall-off (red, drag it) · wind (blue, double-click to add a key) · red fill = particles
          tearing off
        </span>
      </div>
      <canvas className="curve" ref={cv} />
      {keys.map(k => {
        const on = selIds.includes(k.id);
        return (
          <div
            key={k.id}
            className={'key wind' + (on ? ' on' : '')}
            style={{ left: X(k.t), top: Y(k.v) }}
            title={`Wind · bar ${fmtBar(k.t)} · ${Math.round(k.v)} mph`}
            onPointerDown={e => {
              if (e.button !== 0) return;
              e.stopPropagation();
              const add = e.shiftKey || e.ctrlKey || e.metaKey,
                ids = on && !add ? selIds : add ? [...new Set([...selIds, k.id])] : [k.id];
              selectKeys(ids, 'wind');
              startKeyDrag(e, ids, 'wind', X, MAXV / (H - TOP - BOT));
            }}
            onContextMenu={e => {
              e.preventDefault();
              e.stopPropagation();
              const ids = on ? selIds : [k.id];
              selectKeys(ids, 'wind');
              openMenu(e.clientX, e.clientY, ids, k.id);
            }}
          />
        );
      })}
      {tip && (
        <div className="airtip" style={{ left: clamp(tip.x + 12, 0, total - 360) }}>
          {tip.text}
        </div>
      )}
      {hover && <div className="hoverline" style={{ left: hover.x }} />}
      {box && (
        <div
          className="boxsel"
          style={{
            left: Math.min(box.x0, box.x1),
            top: Math.min(box.y0, box.y1),
            width: Math.abs(box.x1 - box.x0),
            height: Math.abs(box.y1 - box.y0),
          }}
        />
      )}
    </div>
  );
}
function EmitterLane({
  e,
  X,
  snap,
  sel,
  select,
}: {
  e: Emitter;
  X: NumFn;
  snap: NumFn;
  sel: Selection;
  select: StudioState['select'];
}) {
  const setEm = useStudio(s => s.setEmitter),
    setView = useStudio(s => s.setView),
    on = sel.kind === 'emitter' && sel.id === e.id,
    ppb = X(1) - X(0);
  const start = (mode: 'move' | 'l' | 'r' | 'burst') =>
    dragH(
      () => ({ start: e.start, end: e.end, burstAt: e.burstAt }),
      (dx, s0) => {
        const d = dx / ppb;
        if (mode === 'move') {
          const ns = snap(s0.start + d),
            sh = ns - s0.start;
          setEm(e.id, { start: ns, end: s0.end + sh, burstAt: s0.burstAt + sh }, 'emv' + e.id);
        }
        if (mode === 'l') setEm(e.id, { start: Math.min(snap(s0.start + d), s0.end - 0.25) }, 'eml' + e.id);
        if (mode === 'r') setEm(e.id, { end: Math.max(snap(s0.end + d), s0.start + 0.25) }, 'emr' + e.id);
        if (mode === 'burst') setEm(e.id, { burstAt: snap(s0.burstAt + d) }, 'emb' + e.id);
      },
    );
  return (
    <div className="lane" style={{ height: LANE.em }}>
      <div
        className={'ebar' + (on ? ' on' : '') + (e.enabled === false ? ' off' : '')}
        style={{ left: X(e.start), width: Math.max(14, X(e.end) - X(e.start)), top: 3 }}
        onPointerDown={ev => {
          select('emitter', e.id);
          setView({ inspector: 'selection' });
          start('move')(ev);
        }}
        title={`${e.name} · drag to move, edges to trim`}
      >
        {e.name}
        {e.mode === 'explode' ? ' · burst' : ` · ${Math.round(e.rate)}/s`}
        <div
          className="h l"
          onPointerDown={ev => {
            select('emitter', e.id);
            start('l')(ev);
          }}
        />
        <div
          className="h r"
          onPointerDown={ev => {
            select('emitter', e.id);
            start('r')(ev);
          }}
        />
      </div>
      {e.mode === 'explode' && (
        <div
          className="burst"
          style={{ left: X(e.burstAt) }}
          onPointerDown={ev => {
            select('emitter', e.id);
            start('burst')(ev);
          }}
          title="Burst moment — drag"
        />
      )}
    </div>
  );
}
