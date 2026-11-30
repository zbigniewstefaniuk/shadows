import { useStudio, usePlay, useProject } from '../../store.ts';
import { clamp } from '../../model/song.ts';
import { runtime } from '../../runtime.ts';
import { tearShare } from '../../model/derive.ts';

const onScale = (mph: number) => `${clamp(mph / 150, 0, 1) * 100}%`;

export function TearMeter() {
  const t = usePlay(s => Math.round(s.t * 10) / 10);
  const grip = useStudio(s => Number(s.valueAt('grip', t)));
  const gripVar = useProject(p => p.scene.gripVar);
  const tearMax = useStudio(s => Number(s.valueAt('tearMax', t)));
  const wind = useStudio(s => Number(s.valueAt('wind', t)));
  const speed = runtime.compiled ? runtime.compiled.speedAt(t) : 0;
  const share = tearShare(speed, grip, gripVar, tearMax);
  const lo = grip * (1 - gripVar / 100);
  const hi = grip * (1 + gripVar / 100);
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
