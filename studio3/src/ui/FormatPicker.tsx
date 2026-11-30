/* The output format: a quick Phone / Desktop / Square switch, more presets in a menu, and a custom size.
   The format is part of the edit (undoable); the preview, the camera's cover framing and every render follow it. */
import { useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import { Dialog } from '@base-ui/react/dialog';
import { useStudio, useProject } from '../store.ts';
import { FORMAT_PRESETS, FORMAT_MAX, FORMAT_MIN, evenSize, formatPreset, ratioLabel } from '../model/project.ts';
import type { Format } from '../model/types.ts';

/** a frame outline at the format's ratio, fitted in a 14 px box */
export function FrameIcon({ w, h, size = 14 }: { w: number; h: number; size?: number }) {
  const k = (size - 2) / Math.max(w, h),
    fw = Math.max(3, w * k),
    fh = Math.max(3, h * k);
  return (
    <svg className="frameicon" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <rect x={(size - fw) / 2} y={(size - fh) / 2} width={fw} height={fh} rx="1.5" />
    </svg>
  );
}

export function FormatPicker() {
  const format = useProject(p => p.format),
    edit = useStudio(s => s.edit),
    setStatus = useStudio(s => s.setStatus);
  const [custom, setCustom] = useState(false);
  const current = formatPreset(format),
    quick = Object.entries(FORMAT_PRESETS).filter(([, p]) => p.quick),
    more = Object.entries(FORMAT_PRESETS).filter(([, p]) => !p.quick),
    onQuick = !!current && !!FORMAT_PRESETS[current].quick;
  const apply = (f: Format, name: string) => {
    if (f.w === format.w && f.h === format.h) return;
    edit(p => {
      p.format = { w: f.w, h: f.h };
    }, null);
    setStatus(`Format: ${name} · ${f.w}×${f.h}. The camera re-frames media clips to fill it; undo goes back.`);
  };
  return (
    <div className="fmt" role="group" aria-label="Output format">
      {quick.map(([key, p]) => (
        <button
          key={key}
          className="fmt-btn"
          data-pressed={current === key ? '' : undefined}
          title={`${p.label} · ${p.ratio} · renders ${p.w}×${p.h}`}
          onClick={() => apply(p, p.label)}
        >
          <FrameIcon w={p.w} h={p.h} />
          <span>{p.label}</span>
        </button>
      ))}
      <Menu.Root>
        <Menu.Trigger
          className="fmt-btn"
          data-pressed={onQuick ? undefined : ''}
          title="More formats and a custom size"
        >
          {onQuick ? (
            <span className="fmt-more">More</span>
          ) : (
            <>
              <FrameIcon w={format.w} h={format.h} />
              <span>{current ? FORMAT_PRESETS[current].label : ratioLabel(format)}</span>
            </>
          )}
          <svg className="fmt-chev" viewBox="0 0 10 10" aria-hidden>
            <path d="M2 3.5l3 3 3-3" />
          </svg>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="cmenu-pos" side="bottom" align="end" sideOffset={6}>
            <Menu.Popup className="cmenu fmt-menu">
              {[...quick, ...more].map(([key, p]) => (
                <Menu.Item key={key} className="cm-item" onClick={() => apply(p, p.label)}>
                  <span className="fmt-row">
                    <FrameIcon w={p.w} h={p.h} />
                    {p.label}
                    {current === key ? <i className="fmt-on" /> : null}
                  </span>
                  <kbd>
                    {p.ratio} · {p.w}×{p.h}
                  </kbd>
                </Menu.Item>
              ))}
              <Menu.Separator className="sep" />
              <Menu.Item className="cm-item" onClick={() => setCustom(true)}>
                <span className="fmt-row">
                  <FrameIcon w={format.w} h={format.h} />
                  Custom size…
                  {current ? null : <i className="fmt-on" />}
                </span>
                <kbd>{current ? '' : `${format.w}×${format.h}`}</kbd>
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {custom && <CustomFormat format={format} onClose={() => setCustom(false)} onApply={f => apply(f, 'Custom')} />}
    </div>
  );
}

/* width × height in pixels, kept even and within the encoders' limits */
function CustomFormat({
  format,
  onClose,
  onApply,
}: {
  format: Format;
  onClose: () => void;
  onApply: (f: Format) => void;
}) {
  const [w, setW] = useState(String(format.w)),
    [h, setH] = useState(String(format.h));
  const f: Format = { w: evenSize(Number(w) || format.w), h: evenSize(Number(h) || format.h) };
  const submit = () => {
    onApply(f);
    onClose();
  };
  const field = (label: string, value: string, set: (v: string) => void, autoFocus = false) => (
    <label className="fmt-field">
      <span>{label}</span>
      <input
        className="num"
        inputMode="numeric"
        autoFocus={autoFocus}
        value={value}
        onChange={e => set(e.target.value.replace(/[^0-9]/g, ''))}
        onKeyDown={e => {
          if (e.key === 'Enter') submit();
        }}
      />
      <em>px</em>
    </label>
  );
  return (
    <Dialog.Root
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet">
          <Dialog.Title className="sheet-title">Custom format</Dialog.Title>
          <Dialog.Description className="sheet-desc">
            The final and master render size. Drafts render at half size; the preview matches the ratio. Sizes are
            rounded to even numbers between {FORMAT_MIN} and {FORMAT_MAX} px.
          </Dialog.Description>
          <div className="fmt-custom">
            <div className="fmt-fields">
              {field('Width', w, setW, true)}
              <button
                className="tb"
                title="Swap width and height"
                onClick={() => {
                  setW(h);
                  setH(w);
                }}
              >
                ⇄
              </button>
              {field('Height', h, setH)}
            </div>
            <div className="fmt-preview">
              <div
                className="fmt-box"
                style={{ width: (f.w * 110) / Math.max(f.w, f.h), height: (f.h * 110) / Math.max(f.w, f.h) }}
              />
              <span>
                {ratioLabel(f)} · {f.w}×{f.h}
              </span>
            </div>
          </div>
          <div className="actions">
            <button className="tb" onClick={onClose}>
              Cancel
            </button>
            <button className="tb prominent" onClick={submit}>
              Use this size
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
