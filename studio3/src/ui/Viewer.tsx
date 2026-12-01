import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useStudio, usePlay, playState, useProject, studio } from '../store.ts';
import { toggleLoop } from '../app/shortcuts.ts';
import { runtime, startRuntime, setPlaying, seek } from '../runtime.ts';
import { Icon, icons } from './controls/icons.tsx';
import { Popup } from './controls/Popup.tsx';
import { fmt, fmtBar, tBar, barT, BEAT, DUR, SONG, sectionAt, clamp } from '../model/song.ts';
import { tearShare } from '../model/derive.ts';
import { errMsg } from '../util.ts';
import { EmitterHandle } from './EmitterHandle.tsx';

let runtimeStarted = false;

export default function Viewer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [engineError, setEngineError] = useState('');
  useEffect(() => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (runtimeStarted || !canvas || !audio) return;
    runtimeStarted = true;
    startRuntime(canvas, audio).catch((e: unknown) => {
      setEngineError(errMsg(e));
      console.error(e);
    });
  }, []);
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
        <SafeGuides w={format.w} h={format.h} />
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
function Hud() {
  const t = usePlay(s => Math.round(s.t * 15) / 15);
  const grip = useStudio(s => Number(s.valueAt('grip', t)));
  const gripVar = useProject(p => p.scene.gripVar);
  const tearMax = useStudio(s => Number(s.valueAt('tearMax', t)));
  const showPhysics = useStudio(s => !!s.view.hud);
  const emitters = useProject(p => p.emitters);
  const speed = runtime.compiled ? runtime.compiled.speedAt(t) : 0;
  const layer = runtime.compiled ? runtime.compiled.layerSpeedAt(t) : 0;
  const [, , sectionName] = sectionAt(tBar(t));
  const share = tearShare(speed, grip, gripVar, tearMax);
  const bar = tBar(t);
  const armed = emitters.filter(e => e.enabled !== false && e.rateSource === 'layer' && bar >= e.start && bar <= e.end);
  const firing = armed.filter(e => layer >= e.rateStartMph);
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
          (armed.length ? ` · triggers: ${armed.map(e => `${e.name} > ${e.rateStartMph}`).join(', ')}` : '')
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
function Transport() {
  const t = usePlay(s => s.t);
  const playing = usePlay(s => s.playing);
  const quality = useStudio(s => s.view.quality);
  const hud = useStudio(s => !!s.view.hud);
  const loop = useStudio(s => s.view.loop);
  const safe = useStudio(s => !!s.view.safe);
  const cinema = useStudio(s => !!s.view.cinema);
  const setView = useStudio(s => s.setView);
  const clips = useProject(p => p.clips);
  const cuts = [0, ...clips.slice(1).map(c => barT(c.start)), DUR];
  const prevCut = () => seek([...cuts].reverse().find(c => c < t - 0.05) ?? 0);
  const nextCut = () => seek(cuts.find(c => c > t + 0.05) ?? DUR - 0.01);
  return (
    <div className="transport">
      <div className="tc">
        {fmt(t)}
        <small>bar {fmtBar(tBar(t))}</small>
      </div>
      <div className="tr-buttons">
        <button className="tb" title="Previous cut (↑)" onClick={prevCut}>
          <Icon d={icons.back} />
        </button>
        <button className="tb" title="Back one beat (←)" onClick={() => seek(t - BEAT)}>
          <Icon d={icons.stepb} />
        </button>
        <button
          className={'tb playbtn' + (playing ? ' on' : '')}
          title="Play / pause (Space)"
          onClick={() => setPlaying(!playing)}
        >
          <Icon d={playing ? icons.pause : icons.play} />
        </button>
        <button className="tb" title="Forward one beat (→)" onClick={() => seek(t + BEAT)}>
          <Icon d={icons.stepf} />
        </button>
        <button className="tb" title="Next cut (↓)" onClick={nextCut}>
          <Icon d={icons.fwd} />
        </button>
      </div>
      <div className="tr-quality">
        <button
          className={'tb icon' + (loop ? ' on' : '')}
          title={loop ? 'Looping · click to play through (L)' : 'Loop the selected clip (L)'}
          onClick={() => toggleLoop(studio(), playState().t)}
        >
          <svg viewBox="0 0 16 16" aria-hidden>
            <path d="M3 9V7.5A2.5 2.5 0 0 1 5.5 5H13M11 3l2 2-2 2M13 7v1.5A2.5 2.5 0 0 1 10.5 11H3M5 13l-2-2 2-2" />
          </svg>
        </button>
        <button
          className={'tb icon' + (safe ? ' on' : '')}
          title="Safe-zone guides (G)"
          onClick={() => setView({ safe: !safe })}
        >
          <svg viewBox="0 0 16 16" aria-hidden>
            <rect x="2" y="2" width="12" height="12" rx="1.5" />
            <rect x="4.5" y="4.5" width="7" height="7" rx="0.5" strokeDasharray="1.5 1.5" />
          </svg>
        </button>
        <button
          className={'tb icon' + (cinema ? ' on' : '')}
          title={cinema ? 'Leave cinema mode (F or Esc)' : 'Cinema mode: the picture fills the window (F)'}
          onClick={() => setView({ cinema: !cinema })}
        >
          <svg viewBox="0 0 16 16" aria-hidden>
            {cinema ? (
              <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" />
            ) : (
              <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" />
            )}
          </svg>
        </button>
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

function SafeGuides({ w, h }: { w: number; h: number }) {
  const on = useStudio(s => !!s.view.safe);
  if (!on) return null;
  return (
    <div className="safe" aria-hidden>
      {h > w ? (
        <>
          <div className="safe-zone top">
            <span>App header</span>
          </div>
          <div className="safe-zone bottom">
            <span>Caption and buttons</span>
          </div>
          <div className="safe-zone right">
            <span>Actions</span>
          </div>
        </>
      ) : (
        <>
          <div className="safe-rect action">
            <span>Action safe</span>
          </div>
          <div className="safe-rect title">
            <span>Title safe</span>
          </div>
        </>
      )}
    </div>
  );
}
