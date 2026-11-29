/* Physics tab readout: air speed vs. the spread of particle grips at the playhead. */
import { useStudio, usePlay, useProject } from '../../store.ts';
import { clamp } from '../../model/song.ts';
import { RT } from '../../runtime.ts';
import { tearShare } from '../../model/derive.ts';

/** the bar spans 0–150 mph; returns a CSS percentage */
const onScale = (mph: number) => `${clamp(mph / 150, 0, 1) * 100}%`;

/* live readout at the playhead: how fast the air moves over the image and how much of it is tearing off */
export function TearMeter() {
  const t = usePlay(s => Math.round(s.t * 10) / 10),
    grip = useStudio(s => Number(s.valueAt('grip', t))),
    gripVar = useProject(p => p.scene.gripVar),
    wind = useStudio(s => Number(s.valueAt('wind', t)));
  const speed = RT.C ? RT.C.speedAt(t) : 0,
    share = tearShare(speed, grip, gripVar),
    lo = grip * (1 - gripVar / 100),
    hi = grip * (1 + gripVar / 100);
  return (
    <div className="tearmeter">
      <div className="tm-head">
        <span>At the playhead</span>
        <b className={share > 0 ? 'hot' : ''}>
          {share > 0 ? `${Math.round(share * 100)}% tearing off` : 'all particles holding'}
        </b>
      </div>
      <div
        className="tm-bar"
        title={`Grips are spread from ${Math.round(lo)} to ${Math.round(hi)} mph (fall-off ± variance)`}
      >
        <div className="tm-grip" style={{ left: onScale(lo), width: onScale(hi - lo) }} />
        <div className="tm-speed" style={{ left: onScale(speed) }} />
      </div>
      <div className="tm-legend">
        <span>air {Math.round(speed)} mph</span>
        <span>wind {Math.round(wind)}</span>
        <span>
          grips {Math.round(lo)}–{Math.round(hi)}
        </span>
      </div>
    </div>
  );
}
