import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useStudio, usePlay, playState, useProject } from '../store.ts';
import { RT, startRuntime, setPlaying, seek } from '../runtime.ts';
import { Icon, I } from './controls/icons.tsx';
import { Popup } from './controls/Popup.tsx';
import { fmt, fmtBar, tBar, barT, BEAT, DUR, SONG, sectionAt, clamp } from '../model/song.ts';
import { tearShare } from '../model/derive.ts';
import { errMsg } from '../util.ts';
import { EmitterHandle } from './EmitterHandle.tsx';

/* The engine is a one-time, app-wide singleton with no teardown, so it is started once per page load
   (React's "initializing the application" pattern), not once per mount. */
let runtimeStarted = false;

/* centre column: the particle canvas, its HUD and the transport */
export default function Viewer() {
  const canvasRef = useRef<HTMLCanvasElement>(null),
    audioRef = useRef<HTMLAudioElement>(null);
  const [engineError, setEngineError] = useState('');
  useEffect(() => {
    const canvas = canvasRef.current,
      audio = audioRef.current;
    if (runtimeStarted || !canvas || !audio) return;
    runtimeStarted = true;
    startRuntime(canvas, audio).catch((e: unknown) => {
      setEngineError(errMsg(e));
      console.error(e);
    });
  }, []);
  /* skim: drag across the picture (8 s per width); click = play/pause */
  const skim = useRef<{ startX: number; startT: number; moved: boolean; wasPlaying: boolean } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    skim.current = { startX: e.clientX, startT: playState().t, moved: false, wasPlaying: playState().playing };
  };
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const s = skim.current;
    if (!s) return;
    const dx = e.clientX - s.startX;
    if (!s.moved && Math.abs(dx) > 4) {
      s.moved = true;
      if (s.wasPlaying) setPlaying(false);
    }
    if (s.moved) seek(clamp(s.startT + (dx / e.currentTarget.getBoundingClientRect().width) * 8, 0, DUR - 0.01));
  };
  const onPointerUp = () => {
    const s = skim.current;
    skim.current = null;
    if (!s) return;
    if (!s.moved) setPlaying(!playState().playing);
    else if (s.wasPlaying) setPlaying(true);
  };
  const format = useProject(p => p.format);
  return (
    <div className="viewer">
      <div className="stage" style={{ '--ar': format.w / format.h }}>
        <canvas ref={canvasRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} />
        <Hud />
        <EmitterHandle canvasRef={canvasRef} />
        {engineError && (
          <div className="toast err" style={{ bottom: 'auto', top: 40 }}>
            Engine error: {engineError}
          </div>
        )}
      </div>
      <Transport />
      <audio ref={audioRef} src={SONG.audio} preload="auto" />
    </div>
  );
}
/* overlay on the picture: the section name; with the physics overlay on, also air speed vs. grip and the share tearing off */
function Hud() {
  const t = usePlay(s => Math.round(s.t * 15) / 15);
  const grip = useStudio(s => Number(s.valueAt('grip', t))),
    gripVar = useProject(p => p.scene.gripVar),
    showPhysics = useStudio(s => !!s.view.hud),
    emitters = useProject(p => p.emitters);
  const speed = RT.C ? RT.C.speedAt(t) : 0,
    layer = RT.C ? RT.C.layerSpeedAt(t) : 0,
    [, , sectionName] = sectionAt(tBar(t)),
    share = tearShare(speed, grip, gripVar),
    bar = tBar(t);
  // speed-triggered emitters in range: are any of them past their threshold right now?
  const armed = emitters.filter(e => e.enabled !== false && e.trigger === 'speed' && bar >= e.start && bar <= e.end),
    firing = armed.filter(e => layer >= e.trigMph);
  if (!showPhysics)
    return (
      <div className="hud">
        <span className="hud-section">{sectionName}</span>
      </div>
    );
  return (
    <div className="hud">
      <span className="hud-section">{sectionName}</span>
      <span
        className={firing.length ? 'hot' : ''}
        title={
          'Speed checker: how fast the layer itself moves (its fastest point, wind not counted)' +
          (armed.length ? ` · triggers: ${armed.map(e => `${e.name} > ${e.trigMph}`).join(', ')}` : '')
        }
      >
        layer {layer.toFixed(0)} mph
        {firing.length ? ` · ${firing.map(e => e.name).join(', ')}` : ''}
      </span>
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
    </div>
  );
}
/* play/pause, beat and cut stepping, timecode and preview quality */
function Transport() {
  const t = usePlay(s => s.t),
    playing = usePlay(s => s.playing),
    quality = useStudio(s => s.view.quality),
    hud = useStudio(s => !!s.view.hud),
    setView = useStudio(s => s.setView),
    clips = useProject(p => p.clips);
  const cuts = [0, ...clips.slice(1).map(c => barT(c.start)), DUR];
  const prevCut = () => seek([...cuts].reverse().find(c => c < t - 0.05) ?? 0),
    nextCut = () => seek(cuts.find(c => c > t + 0.05) ?? DUR - 0.01);
  return (
    <div className="transport">
      <div className="tc">
        {fmt(t)}
        <small>bar {fmtBar(tBar(t))}</small>
      </div>
      <div className="tr-buttons">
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
      </div>
      <div className="tr-quality">
        <button
          className={'tb icon' + (hud ? ' on' : '')}
          title="Physics overlay: air speed, fall-off and tearing (H)"
          onClick={() => setView({ hud: !hud })}
        >
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M2.5 11.5a5.5 5.5 0 0 1 11 0" />
            <path d="M8 11.5l3-4" />
          </svg>
        </button>
        <Popup
          value={String(quality)}
          options={{ 1: 'Fast preview', 2: 'Better preview', 4: 'Best preview' }}
          onChange={v => setView({ quality: v === '4' ? 4 : v === '2' ? 2 : 1 })}
        />
      </div>
    </div>
  );
}
