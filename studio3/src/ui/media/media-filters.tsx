import type { ComponentProps } from 'react';
import type { MediaKind, MediaOrder } from '../../model/media-list.ts';
import { useStudio } from '../../store.ts';
import { Popup } from '../controls/popup.tsx';
import { Segmented } from '../controls/segmented.tsx';

const KIND_LABELS: Record<MediaKind, string> = { all: 'All', video: 'Videos', photo: 'Photos' };
const ORDER_LABELS: Record<MediaOrder, string> = {
  used: 'In this film first',
  newest: 'Newest first',
  name: 'By name',
};

interface MediaSearchProps extends Pick<ComponentProps<'input'>, 'ref' | 'onKeyDown'> {
  query: string;
  onChange: (query: string) => void;
}

export function MediaSearch({ query, onChange, ...input }: MediaSearchProps) {
  return (
    <input
      {...input}
      type="search"
      className="media-search"
      placeholder="Search"
      aria-label="Search the library"
      value={query}
      onChange={e => onChange(e.target.value)}
    />
  );
}

export function MediaKindSwitch() {
  const kind = useStudio(s => s.view.mediaKind);
  const setView = useStudio(s => s.setView);
  return <Segmented small value={kind} options={KIND_LABELS} onChange={mediaKind => setView({ mediaKind })} />;
}

export function MediaOrderPopup() {
  const order = useStudio(s => s.view.mediaOrder);
  const setView = useStudio(s => s.setView);
  return <Popup value={order} options={ORDER_LABELS} onChange={mediaOrder => setView({ mediaOrder })} />;
}
