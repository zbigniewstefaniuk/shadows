/* Selection tab for an emitter: name, on/off, timing, and its parameter groups. */
import { useStudio, useProject } from '../../store.ts';
import { Section } from '../controls/Section.tsx';
import { ParamRow } from '../controls/ParamRow.tsx';
import { EMITTER_GROUPS } from '../../model/project.ts';
import { BAR_END } from '../../model/song.ts';
import type { Emitter } from '../../model/types.ts';
import { NumRow } from './NumRow.tsx';

/** params that don't apply to this emitter's mode, shape or direction */
const isHidden = (e: Emitter, key: string) =>
  (e.mode === 'explode' && key === 'rate') ||
  (e.mode !== 'explode' && (key === 'burst' || key === 'burstAt')) ||
  (!['box', 'sphere', 'disc'].includes(e.type) && key.startsWith('size') && key.length === 5) ||
  (e.dir !== 'directional' && (key === 'dirX' || key === 'dirY'));

export function EmitterPanel({ id }: { id: string }) {
  const emitter = useProject(p => p.emitters.find(x => x.id === id)),
    setEmitter = useStudio(s => s.setEmitter),
    deleteEmitter = useStudio(s => s.deleteEmitter),
    duplicateEmitter = useStudio(s => s.duplicateEmitter);
  if (!emitter) return <div className="empty">Select an emitter in the timeline, or add one from the Library.</div>;
  const { start, end } = emitter;
  return (
    <>
      <div className="phead" style={{ position: 'static' }}>
        <input
          className="num"
          style={{ width: 'auto', flex: 1, textAlign: 'left', fontFamily: 'var(--font)' }}
          value={emitter.name}
          onChange={ev => setEmitter(id, { name: ev.target.value }, 'name' + id)}
        />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--t2)' }}>
          <input
            type="checkbox"
            className="check"
            checked={emitter.enabled !== false}
            onChange={ev => setEmitter(id, { enabled: ev.target.checked })}
          />
          On
        </label>
      </div>
      <Section title="Timing">
        <NumRow
          label="Starts at bar"
          unit="bar"
          value={start + 1}
          min={0}
          max={BAR_END + 1}
          step={0.25}
          onChange={v => setEmitter(id, { start: Math.min(v - 1, end - 0.25) }, 'st' + id)}
        />
        <NumRow
          label="Ends at bar"
          unit="bar"
          value={end + 1}
          min={0}
          max={BAR_END + 1}
          step={0.25}
          onChange={v => setEmitter(id, { end: Math.max(v - 1, start + 0.25) }, 'en' + id)}
        />
        <div className="btnrow">
          <button className="pill" onClick={() => duplicateEmitter(id)}>
            Duplicate
          </button>
          <button className="pill danger" onClick={() => deleteEmitter(id)}>
            Delete emitter
          </button>
        </div>
      </Section>
      {EMITTER_GROUPS.map(([title, params]) => (
        <Section key={title} title={title}>
          {params
            .filter(p => !isHidden(emitter, p.key))
            .map(p =>
              p.key === 'burstAt' ? (
                <NumRow
                  key="b"
                  label="Burst at bar"
                  unit="bar"
                  value={emitter.burstAt + 1}
                  min={0}
                  max={BAR_END + 1}
                  step={0.25}
                  onChange={v =>
                    setEmitter(
                      id,
                      { burstAt: v - 1, start: Math.min(start, v - 1.25), end: Math.max(end, v - 1 + 1) },
                      'ba' + id,
                    )
                  }
                />
              ) : (
                <ParamRow key={p.key} path={`em:${id}.${p.key}`} />
              ),
            )}
        </Section>
      ))}
    </>
  );
}
