import { studio, usePlay, useProject, useStudio } from '../../store.ts';
import { seek } from '../../runtime.ts';
import { useMedia } from '../../server/media.ts';
import { useScenePictures } from '../../ray-scene-frames.ts';
import { useSubjectView } from '../use-subject-view.ts';
import { scopeOf } from '../../model/param-path.ts';
import { clipShownAt, laneOf, layerOf } from '../../model/layers.ts';
import { raySceneLabel, showsOnlyScene } from '../../model/ray-scene.ts';
import type { Clip, Project } from '../../model/types.ts';
import { fmtBar, sectionAt, tBar } from '../../model/song.ts';
import { clipStartTime } from '../timeline/clips/clip-menu.ts';
import { paramLabel } from '../timeline/labels.ts';
import { scenePictureOf } from './scene-pictures.ts';
import { useCurrentClip } from './use-current-clip.ts';

export function SelectionHeader() {
  const selection = useStudio(s => s.selection);
  if (selection.kind === 'emitter') return <EmitterHeader id={selection.id} />;
  if (selection.kind === 'key') return <KeyHeader ids={selection.ids} path={selection.path} />;
  return <ClipHeader />;
}

const bars = (a: number, b: number) => `bars ${fmtBar(a)}–${fmtBar(b)}`;

function clipPlace(project: Project, { id }: Clip): string {
  const lane = laneOf(project, id);
  return `${layerOf(project, id)?.name ?? 'Main'} · clip ${lane.findIndex(clip => clip.id === id) + 1} of ${lane.length}`;
}

function ClipHeader() {
  const clip = useCurrentClip();
  const media = useMedia();
  const { label, problem } = useSubjectView(clip.subject);
  const { rayScene } = clip;
  const place = useProject(p => clipPlace(p, clip));
  return (
    <div className="selhead for-clip">
      <div className="selhead-thumb">
        <ClipThumb clip={clip} />
      </div>
      <div className="selhead-text">
        <b title={problem || undefined}>{rayScene && showsOnlyScene(clip) ? raySceneLabel(rayScene, media) : label}</b>
        <small>
          {place} · {sectionAt(clip.start)[2]} · {bars(clip.start, clip.end)}
        </small>
        <PreviewNote clip={clip} />
      </div>
    </div>
  );
}

function ClipThumb({ clip }: { clip: Clip }) {
  const { item } = useSubjectView(clip.subject);
  const drawnScene = useScenePictures(pictures => pictures[clip.id]);
  const scenePicture = clip.rayScene && (drawnScene ?? scenePictureOf(clip.rayScene.world));
  if (scenePicture && showsOnlyScene(clip)) return <img src={scenePicture} alt="" />;
  if (item?.type === 'photo') return <img src={`/${item.src}`} alt="" />;
  if (item?.type === 'video') return <video src={`/${item.src}#t=0.5`} muted preload="metadata" />;
  return <i className="selhead-icon">✦</i>;
}

function PreviewNote({ clip }: { clip: Clip }) {
  const project = useProject(p => p);
  const isShown = usePlay(({ t }) => clipShownAt(project, tBar(t)).id === clip.id);
  if (isShown) return <small className="scope-line">Changes here affect only this clip</small>;
  return (
    <small className="scope-line away">
      The preview shows another clip
      <button onClick={() => seek(clipStartTime(clip))}>Show this one</button>
    </small>
  );
}

function EmitterHeader({ id }: { id: string }) {
  const e = useProject(p => p.emitters.find(x => x.id === id));
  if (!e) return null;
  return (
    <div className="selhead">
      <div className="selhead-thumb emitter">
        <i className="selhead-icon">✺</i>
      </div>
      <div className="selhead-text">
        <b>{e.name}</b>
        <small>
          Emitter · {e.mode === 'explode' ? 'burst' : 'continuous'} · {sectionAt(e.start)[2]} · {bars(e.start, e.end)}
        </small>
      </div>
    </div>
  );
}

function leaveKeys(path: string | null) {
  const { select, selectKeys } = studio();
  const scope = path ? scopeOf(path) : null;
  if (scope && scope.kind !== 'project') select(scope.kind, scope.id);
  else selectKeys([], null);
}

function KeyHeader({ ids, path }: { ids: string[]; path: string | null }) {
  const label = useProject(p => (path ? paramLabel(p, path) : 'several settings'));
  return (
    <div className="selhead">
      <div className="selhead-thumb for-key">
        <i className="selhead-icon">◆</i>
      </div>
      <div className="selhead-text">
        <b>
          {ids.length} keyframe{ids.length === 1 ? '' : 's'}
        </b>
        <small>{label}</small>
      </div>
      <button
        className="pill selhead-back"
        title="Back to what these keyframes move (Esc)"
        onClick={() => leaveKeys(path)}
      >
        Back
      </button>
    </div>
  );
}
