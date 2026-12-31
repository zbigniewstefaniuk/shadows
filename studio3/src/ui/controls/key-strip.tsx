import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { SAME_BAR } from '../../constants.ts';
import { lengthOf, type Span } from '../../model/arrange.ts';
import { DUR, clamp, fmtBar, tBar } from '../../model/song.ts';
import { paramSpec } from '../../model/project.ts';
import type { Key } from '../../model/types.ts';
import { seek } from '../../runtime.ts';
import { currentProject, studio, usePlay } from '../../store.ts';
import { keySecond } from '../../store/key-time.ts';
import { startKeyDrag } from '../timeline/key-drag.ts';
import { keyMenu } from '../timeline/key-menu.ts';
import { formatValue } from '../timeline/labels.ts';
import type { ClientPoint } from '../timeline/layout.ts';
import { ContextMenu, type MenuEntry } from './context-menu.tsx';

interface KeyStripProps {
  readonly path: string;
  readonly keys: readonly Key[];
  readonly span: Span;
}

interface OpenedMenu {
  readonly at: ClientPoint;
  readonly items: MenuEntry[];
}

const percentOf = (bar: number, span: Span) => `${(100 * (bar - span.start)) / lengthOf(span)}%`;
const isOn = (bar: number, { start, end }: Span) => bar > start - SAME_BAR && bar < end + SAME_BAR;

export function KeyStrip({ path, keys, span }: KeyStripProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<OpenedMenu | null>(null);
  const spec = paramSpec(path);
  const secondsAt = ({ clientX }: ClientPoint) => {
    const { left, width } = stripRef.current?.getBoundingClientRect() ?? { left: 0, width: 1 };
    const bar = span.start + clamp((clientX - left) / width, 0, 1) * lengthOf(span);
    return clamp(keySecond(currentProject(), path, bar), 0, DUR);
  };
  const grab = (event: PointerEvent, key: Key) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    seek(keySecond(currentProject(), path, key.t));
    studio().setFocusParam(path);
    startKeyDrag({
      event,
      ids: [key.id],
      anchorId: key.id,
      valuePath: null,
      pxPerBar: (stripRef.current?.clientWidth ?? 1) / lengthOf(span),
      valuePerPx: 0,
    });
  };
  const openMenu = (event: MouseEvent, key: Key) => {
    event.preventDefault();
    event.stopPropagation();
    const edit = { label: 'Edit its value and easing…', onClick: () => studio().selectKeys([key.id], path) };
    setMenu({
      at: { clientX: event.clientX, clientY: event.clientY },
      items: [edit, '-', ...keyMenu([key.id], key.id)],
    });
  };
  return (
    <div
      ref={stripRef}
      className="keystrip"
      title="Click to go there · double-click to add a keyframe · drag a keyframe to move it"
      onPointerDown={e => {
        if (e.button === 0) seek(secondsAt(e));
      }}
      onDoubleClick={e => studio().toggleKey(path, secondsAt(e))}
    >
      {keys
        .filter(key => isOn(key.t, span))
        .map(key => (
          <i
            key={key.id}
            className={`keystrip-key ${key.interp}`}
            style={{ left: percentOf(key.t, span) }}
            title={`Bar ${fmtBar(key.t)} · ${formatValue(key.v, spec)} · drag to move, right-click for easing`}
            onPointerDown={e => grab(e, key)}
            onDoubleClick={e => e.stopPropagation()}
            onContextMenu={e => openMenu(e, key)}
          />
        ))}
      <StripPlayhead span={span} />
      {menu && <ContextMenu x={menu.at.clientX} y={menu.at.clientY} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}

function StripPlayhead({ span }: { span: Span }) {
  const left = usePlay(({ t }) => (isOn(tBar(t), span) ? percentOf(tBar(t), span) : null));
  return left && <b className="keystrip-playhead" style={{ left }} />;
}
