import type { ReactNode } from 'react';
import type { MediaShelf } from '../../model/media-list.ts';
import type { MediaItem } from '../../model/types.ts';

interface MediaShelvesProps {
  shelves: MediaShelf[];
  query: string;
  renderTile: (item: MediaItem) => ReactNode;
}

export function MediaShelves({ shelves, query, renderTile }: MediaShelvesProps) {
  if (shelves.every(({ items }) => items.length === 0))
    return <p className="lib-empty">{query ? `Nothing matches “${query}”.` : 'Nothing here yet.'}</p>;
  return shelves.map(({ title, items }) => (
    <section key={title} className="lib-shelf">
      {title && (
        <h3>
          {title} <span>{items.length}</span>
        </h3>
      )}
      <div className="lib-grid">{items.map(renderTile)}</div>
    </section>
  ));
}
