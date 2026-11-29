import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useStudio, usePlay, playState, useProject } from '../store.ts';
import { RT, startRuntime, setPlaying, seek } from '../runtime.ts';
import { Icon, I, Popup } from './controls.tsx';
import { fmt, fmtBar, tBar, barT, BEAT, DUR, sectionAt, clamp } from '../model/song.ts';
import { tearShare } from '../model/derive.ts';
import { errMsg } from '../util.ts';

let started = false;
export default function Viewer() {
  const cv = useRef<HTMLCanvasElement>(null),
    au = useRef<HTMLAudioElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const canvas = cv.current,
      audio = au.current;
    if (started || !canvas || !audio) return;
    started = true;
    startRuntime(canvas, audio).catch((e: unknown) => {
      setErr(errMsg(e));
      console.error(e);
    });
  }, []);
  /* skim: drag across the picture (8 s per width); click = play/pause */
  const drag = useRef<{ x: number; t: number; moved: boolean; was: boolean } | null>(null);
  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, t: playState().t, moved: false, was: playState().playing };
  };
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 4) {
      d.moved = true;
      if (d.was) setPlaying(false);
    }
    if (d.moved) seek(clamp(d.t + (dx / e.currentTarget.getBoundingClientRect().width) * 8, 0, DUR - 0.01));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) setPlaying(!playState().playing);
    else if (d.was) setPlaying(true);
  };
  return (
    <div className="viewer">
      <div className="stage">
        <canvas ref={cv} width="540" height="960" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} />
        <Hud />
        {err && (
          <div className="toast err" style={{ bottom: 'auto', top: 40 }}>
            Engine error: {err}
          </div>
        )}
      </div>
      <Transport />
      <audio ref={au} src="/assets/track.m4a" preload="auto" />
    </div>
  );
}
function Hud() {
  const t = usePlay(s => Math.round(s.t * 15) / 15);
  const grip = useStudio(s => Number(s.valueAt('grip', t))),
    gripVar = useProject(p => p.scene.gripVar),
    building = useStudio(s => s.status);
  const C = RT.C,
    speed = C ? C.speedAt(t) : 0,
    sec = sectionAt(tBar(t)),
    share = tearShare(speed, grip, gripVar);
  return (
    <div className="hud">
      <span>{sec[2]}</span>
      <span
        className={share > 0 ? 'hot' : ''}
        title="Fastest air speed any part of the image feels right now (motion + wind) · fall-off speed"
      >
        {speed.toFixed(0)} / {Math.round(grip)} mph
      </span>
      {share > 0 && (
        <span className="hot" title="Share of image particles whose grip is below the current air speed">
          {Math.round(share * 100)}% tearing off
        </span>
      )}
      {building ? <span>{building}</span> : null}
    </div>
  );
}
function Transport() {
  const t = usePlay(s => s.t),
    playing = usePlay(s => s.playing),
    quality = useStudio(s => s.view.quality),
    setView = useStudio(s => s.setView),
    clips = useProject(p => p.clips);
  const cuts = [0, ...clips.slice(1).map(c => barT(c.start)), DUR];
  const prevCut = () => seek([...cuts].reverse().find(c => c < t - 0.05) ?? 0),
    nextCut = () => seek(cuts.find(c => c > t + 0.05) ?? DUR - 0.01);
  return (
    <div className="transport">
      <button className="tb" title="Previous cut (↑)" onClick={prevCut}>
        <Icon d={I.back} />
      </button>
      <button className="tb" title="Back one beat (←)" onClick={() => seek(t - BEAT)}>
        <Icon d={I.stepb} />
      </button>
      <button
        className={'tb playbtn' + (playing ? ' on' : '')}
        title="Play / pause (Space)"
        onClick={() => setPlaying(!playing)}
      >
        <Icon d={playing ? I.pause : I.play} />
      </button>
      <button className="tb" title="Forward one beat (→)" onClick={() => seek(t + BEAT)}>
        <Icon d={I.stepf} />
      </button>
      <button className="tb" title="Next cut (↓)" onClick={nextCut}>
        <Icon d={I.fwd} />
      </button>
      <div className="tc">
        {fmt(t)}
        <small>bar {fmtBar(tBar(t))}</small>
      </div>
      <div style={{ width: 150 }}>
        <Popup
          value={String(quality)}
          options={{ 1: 'Preview · 131k', 2: 'Preview · 262k', 4: 'Preview · 524k (full)' }}
          onChange={v => setView({ quality: v === '4' ? 4 : v === '2' ? 2 : 1 })}
        />
      </div>
    </div>
  );
}
