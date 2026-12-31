import { useState } from 'react';
import { useMedia } from '../../server/media.ts';
import { NEBULA_SUBJECT } from '../../constants.ts';
import { defaultElement, elementOf, elementSubject, ELEMENT_KINDS, ELEMENTS } from '../../model/elements.ts';
import type { ClipElement, MediaItem } from '../../model/types.ts';
import { Popup } from '../controls/popup.tsx';

export function particleOptions(subject: string, media: MediaItem[]): Record<string, string> {
  const current = elementOf(subject);
  return Object.fromEntries([
    [NEBULA_SUBJECT, 'Particle nebula'],
    ...ELEMENT_KINDS.map((kind): [string, string] => [
      current?.kind === kind ? subject : elementSubject(defaultElement(kind, media)),
      ELEMENTS[kind],
    ]),
  ]);
}

export const imageOptions = (media: MediaItem[]) =>
  Object.fromEntries(media.filter(item => item.type === 'photo').map(item => [item.id, item.label]));

const textStyle = { width: '100%', textAlign: 'left', fontFamily: 'var(--font)' } as const;

interface TextRowProps {
  label: string;
  value: string;
  multiline: boolean;
  onCommit: (value: string) => void;
}

export function TextRow({ label, value, multiline, onCommit }: TextRowProps) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <div className="row">
      <div className="lab static">{label}</div>
      <div className="ctl">
        {multiline ? (
          <textarea
            className="num"
            rows={2}
            style={{ ...textStyle, height: 'auto', resize: 'vertical' }}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            onBlur={commit}
          />
        ) : (
          <input
            className="num"
            style={textStyle}
            value={draft}
            onChange={event => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={event => {
              if (event.key === 'Enter') commit();
            }}
          />
        )}
      </div>
      <span />
    </div>
  );
}

interface PickerRowProps {
  label: string;
  value: string;
  options: Record<string, string>;
  onChange: (value: string) => void;
}

export const PickerRow = ({ label, value, options, onChange }: PickerRowProps) => (
  <div className="row">
    <div className="lab static">{label}</div>
    <div className="ctl">
      <Popup value={value} options={options} onChange={onChange} />
    </div>
    <span />
  </div>
);

interface ElementFieldsProps {
  element: ClipElement;
  onChange: (subject: string) => void;
}

export function ElementFields({ element, onChange }: ElementFieldsProps) {
  const media = useMedia();
  const update = (next: ClipElement) => onChange(elementSubject(next));
  if (element.kind === 'empty') return null;
  if (element.kind === 'text')
    return (
      <>
        <TextRow
          key={'text' + element.text}
          label="Text"
          value={element.text}
          multiline
          onCommit={text => update({ ...element, text })}
        />
        <TextRow
          key={'hot' + element.hot}
          label="Hot word"
          value={element.hot}
          multiline={false}
          onCommit={hot => update({ ...element, hot: hot.trim() })}
        />
        <p className="help">One line per row of text. The hot word glows in the accent colour.</p>
      </>
    );
  const images = imageOptions(media);
  return (
    <>
      <PickerRow
        label="Logo image"
        value={element.logo}
        options={images}
        onChange={logo => update({ ...element, logo })}
      />
      {element.kind === 'logoPhoto' && (
        <>
          <PickerRow
            label="Photo"
            value={element.photo}
            options={images}
            onChange={photo => update({ ...element, photo })}
          />
          <p className="help">The photo shows through the black areas of the logo image.</p>
        </>
      )}
    </>
  );
}
