import { SAME_BAR } from '../../constants.ts';
import { findClip } from '../../model/layers.ts';
import { isAnimated, keysWithin } from '../../model/own-settings.ts';
import { clipPath, scopeOf } from '../../model/param-path.ts';
import { paramSpec } from '../../model/project.ts';
import { forgetSceneMoves } from '../../model/ray-scene.ts';
import { sceneSettingPath } from '../../model/scene-settings.ts';
import { BAR_START, barT, tBar } from '../../model/song.ts';
import { loaded } from '../helpers.ts';
import { barInScope } from '../key-time.ts';
import { animateMove, putKey, startAnimating } from '../put-key.ts';
import { settingAt, storeSetting } from '../setting-values.ts';
import type { ParamsSlice, StudioSlice } from '../types.ts';

export const paramsSlice: StudioSlice<ParamsSlice> = (set, get) => ({
  valueAt: (path, tSec) => settingAt(loaded(get().project), path, tBar(tSec)),
  setParam(path, value, tSec, tag) {
    const { view, edit } = get();
    const canAnimate = paramSpec(path)?.anim === true && typeof value === 'number';
    edit(
      p => {
        const animated = isAnimated(p.anim, path);
        if (!canAnimate || (!animated && view.keying === 'manual')) {
          storeSetting(p, path, value);
          return;
        }
        const bar = barInScope(p, path, tBar(tSec));
        if (!animated) startAnimating(p, path, bar);
        putKey(p, path, bar, value);
      },
      tag || 'param:' + path,
    );
  },
  toggleKey(path, tSec) {
    if (!paramSpec(path)?.anim) return;
    const bar = barInScope(loaded(get().project), path, tBar(tSec));
    const value = Number(get().valueAt(path, barT(bar)));
    get().edit(p => {
      if (!isAnimated(p.anim, path) && animateMove(p, path)) return;
      const keys = p.anim[path] ?? [];
      const kept = keys.filter(key => Math.abs(key.t - bar) >= SAME_BAR);
      if (kept.length === keys.length) {
        if (!keys.length && scopeOf(path).kind === 'clip') storeSetting(p, path, value);
        putKey(p, path, bar, value);
      } else if (kept.length) p.anim[path] = kept;
      else delete p.anim[path];
    });
    set({ focusParam: path });
  },
  clearKeys(path, tSec) {
    const value = get().valueAt(path, tSec);
    get().edit(p => {
      delete p.anim[path];
      storeSetting(p, path, value);
    });
  },
  animateAcross(path, { start, end }) {
    const p = loaded(get().project);
    const ends = [Math.max(start, BAR_START), end].map(bar => ({ bar, value: Number(settingAt(p, path, bar)) }));
    get().edit(q => {
      if (!isAnimated(q.anim, path)) startAnimating(q, path, ends[0].bar);
      for (const { bar, value } of ends) putKey(q, path, bar, value);
    });
    set({ focusParam: path });
  },
  forgetScene(clipId, world, params) {
    get().edit(p => {
      const clip = findClip(p, clipId);
      if (clip) forgetSceneMoves(clip, world, params);
      for (const param of params) delete p.anim[sceneSettingPath(clipId, { world, param })];
    });
  },
  setOnlyHere(clipId, key) {
    get().edit(p => {
      const clip = findClip(p, clipId);
      if (!clip) return;
      const path = clipPath(clipId, key);
      storeSetting(p, path, settingAt(p, key, clip.start));
      if (isAnimated(p.anim, key)) p.anim[path] = keysWithin(p.anim[key], clip);
      if (!isAnimated(p.anim, path)) delete p.anim[path];
    });
  },
  followProject(path) {
    const scope = scopeOf(path);
    if (scope.kind !== 'clip') return;
    get().edit(p => {
      const clip = findClip(p, scope.id);
      if (clip?.ownValues) delete clip.ownValues[scope.key];
      delete p.anim[path];
    });
  },
  setFallOff(patch, tag) {
    get().edit(p => {
      Object.assign(p.fallOff, patch);
    }, tag ?? 'fallOff');
  },
});
