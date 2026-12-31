import { useRef } from 'react';
import { acceptOf, importFiles } from '../../app/import-files.ts';
import { Icon, icons } from '../controls/icons.tsx';

export function ImportButton() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        className="media-import"
        title="Import photos, videos or a song. You can also drop them anywhere in the window."
        aria-label="Import photos, videos or a song"
        onClick={() => input.current?.click()}
      >
        <Icon d={icons.plus} size={13} />
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept={acceptOf('photo', 'video', 'song')}
        hidden
        onChange={e => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void importFiles(files);
        }}
      />
    </>
  );
}
