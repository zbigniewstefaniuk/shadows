import { clipNumber } from '../../model/layers.ts';
import { storyboardOf } from '../../model/storyboard.ts';
import { useProject, useStudio } from '../../store.ts';
import { FilmViewSwitch } from '../film-view-switch.tsx';
import { ResizeHandle } from '../timeline/resize-handle.tsx';
import { ShotCard } from './shot-card.tsx';

export function Storyboard() {
  const clips = useProject(p => p.clips);
  const layers = useProject(p => p.layers);
  const { w, h } = useProject(p => p.format);
  const isPicking = useStudio(s => s.view.picking !== null);
  const sections = storyboardOf({ clips, layers });
  const clipCount = sections.reduce((count, section) => count + section.clips.length, 0);
  return (
    <div className="timeline" inert={isPicking}>
      <ResizeHandle />
      <div className="tl-bar">
        <FilmViewSwitch />
        <span className="tl-div" />
        <span className="dim">{clipCount} clips · click one to see it, Replace or drop a picture to swap it</span>
      </div>
      <div className="storyboard" style={{ '--shape': w / h }}>
        {sections.map(section => (
          <section key={section.bar} style={{ '--clips': section.clips.length }}>
            <h3 data-kind={section.kind}>
              {section.label} <span>{section.clips.length === 1 ? '1 clip' : `${section.clips.length} clips`}</span>
            </h3>
            <div className="shots">
              {section.clips.map(clip => (
                <ShotCard key={clip.id} clip={clip} number={clipNumber({ clips, layers }, clip.sourceId)} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
