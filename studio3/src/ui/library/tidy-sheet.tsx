import { Dialog } from '@base-ui/react/dialog';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { usedElsewhereQuery } from '../../app/media-uses.ts';
import { BYTES_PER_MB } from '../../constants.ts';
import type { Twins } from '../../model/media-faults.ts';
import { mediaIdsIn } from '../../model/media-ids.ts';
import type { MediaItem } from '../../model/types.ts';
import { cropFrame, keepAsItIs, mergeMedia, removeMedia, renameMedia, useMedia } from '../../server/media.ts';
import { studio, useProject } from '../../store.ts';
import { MediaThumb } from '../media/media-thumb.tsx';
import { useUntidy } from './use-untidy.ts';

type Job = () => Promise<unknown>;

const close = () => studio().setView({ tidying: false });
const merge = ({ drop, keep }: Twins) => mergeMedia({ drop: drop.id, keep: keep.id });

function whyKept({ drop, keep }: Twins['fault']): string {
  if (drop.framed && !keep.framed) return 'The first one has a white frame.';
  if (drop.width * drop.height !== keep.width * keep.height)
    return `The marked one is ${keep.width} × ${keep.height}, the other ${drop.width} × ${drop.height}.`;
  const [kept, dropped] = [keep, drop].map(({ bytes }) => Math.round(bytes / BYTES_PER_MB));
  if (kept !== dropped) return `The marked file is bigger: ${kept} MB instead of ${dropped} MB.`;
  return 'Both files are equally good.';
}

export function TidySheet() {
  const { unreadable, twins, frames, names } = useUntidy();
  const tidy = useMutation({
    mutationFn: (job: Job) => job(),
    meta: { doing: 'Tidying up the library…', failed: 'The library was not tidied up' },
  });
  const run = (job: Job) => () => tidy.mutate(job);
  const canTidyAll = twins.length + frames.length > 0;
  const tidyAll = async () => {
    for (const pair of twins) await merge(pair);
    for (const { id } of frames) await cropFrame(id);
  };
  return (
    <Dialog.Root open onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Backdrop className="scrim" />
        <Dialog.Popup className="sheet tidy">
          <header>
            <Dialog.Title className="sheet-title">Tidy up the library</Dialog.Title>
            <Dialog.Description className="sheet-desc">
              Nothing is deleted: removed files go to assets/media/_removed.
            </Dialog.Description>
          </header>
          <div className="tidy-body">
            {unreadable.length > 0 && (
              <TidySection
                title="Files that can’t be read"
                note="Remove it, then import the same file again and its clips get it back."
              >
                {unreadable.map(item => (
                  <TidyItem key={item.id} title={item.label} text="The file is missing or damaged.">
                    <button className="tb" disabled={tidy.isPending} onClick={run(() => removeMedia([item.id]))}>
                      Remove
                    </button>
                  </TidyItem>
                ))}
              </TidySection>
            )}
            {twins.length > 0 && (
              <TidySection title="The same picture twice" note="Clips in all your projects switch to the marked one.">
                {twins.map(pair => (
                  <TidyItem
                    key={pair.drop.id}
                    title={pair.keep.label}
                    text={whyKept(pair.fault)}
                    thumbs={
                      <>
                        <MediaThumb item={pair.drop} />
                        <div className="kept">
                          <MediaThumb item={pair.keep} />
                        </div>
                      </>
                    }
                  >
                    <button
                      className="tb"
                      disabled={tidy.isPending}
                      onClick={run(() => keepAsItIs(pair.drop.id, `twin:${pair.keep.id}`))}
                    >
                      Keep both
                    </button>
                    <button className="tb filled" disabled={tidy.isPending} onClick={run(() => merge(pair))}>
                      Keep the marked one
                    </button>
                  </TidyItem>
                ))}
              </TidySection>
            )}
            {frames.length > 0 && (
              <TidySection title="White frame around the picture" note="After cropping, the AI depth is made again.">
                {frames.map(item => (
                  <TidyItem
                    key={item.id}
                    title={item.label}
                    text="The frame shows in the film as a white border."
                    thumbs={<MediaThumb item={item} />}
                  >
                    <button className="tb" disabled={tidy.isPending} onClick={run(() => keepAsItIs(item.id, 'frame'))}>
                      Leave it
                    </button>
                    <button className="tb filled" disabled={tidy.isPending} onClick={run(() => cropFrame(item.id))}>
                      Crop the frame
                    </button>
                  </TidyItem>
                ))}
              </TidySection>
            )}
            <Names names={names} />
            <Unused leftOut={twins.flatMap(({ drop, keep }) => [drop, keep])} />
          </div>
          <div className="actions">
            <Dialog.Close className={canTidyAll ? 'tb' : 'tb prominent'}>{canTidyAll ? 'Later' : 'Done'}</Dialog.Close>
            {canTidyAll && (
              <button className="tb prominent" disabled={tidy.isPending} onClick={run(tidyAll)}>
                {tidy.isPending ? 'Tidying up…' : 'Tidy up all'}
              </button>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface TidySectionProps {
  title: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
}

function TidySection({ title, note, action, children }: TidySectionProps) {
  return (
    <section>
      <div className="tidy-title">
        <h3>{title}</h3>
        <small>{note}</small>
        {action}
      </div>
      {children}
    </section>
  );
}

interface TidyItemProps {
  title: string;
  text: string;
  thumbs?: ReactNode;
  children: ReactNode;
}

function TidyItem({ title, text, thumbs, children }: TidyItemProps) {
  return (
    <div className="tidy-item">
      {thumbs}
      <p>
        <b>{title}</b>
        {text}
      </p>
      {children}
    </div>
  );
}

function Names({ names }: { names: MediaItem[] }) {
  const media = useMedia();
  const [renamed, setRenamed] = useState<string[]>([]);
  const rename = useMutation({
    mutationFn: ({ id, label }: Pick<MediaItem, 'id' | 'label'>) => renameMedia(id, label),
    onSuccess: (_reply, { id }) => setRenamed(ids => [...ids, id]),
    meta: { doing: 'Renaming…', failed: 'It was not renamed' },
  });
  const keep = useMutation({
    mutationFn: async () => {
      for (const { id } of names) await keepAsItIs(id, 'name');
    },
    meta: { doing: 'Keeping the names…', failed: 'The names were not kept' },
  });
  const listed = media.filter(item => names.includes(item) || renamed.includes(item.id));
  if (!listed.length) return null;
  const goToNext = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const fields = [...(e.currentTarget.closest('section')?.querySelectorAll('input') ?? [])];
    const next = fields[fields.indexOf(e.currentTarget) + 1];
    if (next) next.focus();
    else e.currentTarget.blur();
  };
  return (
    <TidySection
      title="Names that say nothing"
      note="A new name is saved when you leave the field."
      action={
        names.length > 0 && (
          <button className="tb" disabled={keep.isPending} onClick={() => keep.mutate()}>
            Keep these names
          </button>
        )
      }
    >
      <div className="tidy-grid">
        {listed.map(item => (
          <label key={item.id} title={item.label}>
            <MediaThumb item={item} />
            <input
              className="num home-text"
              aria-label={`New name for ${item.label}`}
              placeholder={item.label}
              onKeyDown={goToNext}
              onBlur={e => {
                const label = e.target.value.trim();
                if (label && label !== item.label) rename.mutate({ id: item.id, label });
              }}
            />
          </label>
        ))}
      </div>
    </TidySection>
  );
}

function Unused({ leftOut }: { leftOut: MediaItem[] }) {
  const media = useMedia();
  const project = useProject(p => p);
  const { data: usedElsewhere } = useQuery(usedElsewhereQuery(project.meta.id));
  const remove = useMutation({
    mutationFn: (id: string) => removeMedia([id]),
    meta: { doing: 'Removing…', failed: 'It was not removed' },
  });
  if (!usedElsewhere) return null;
  const used = new Set([...mediaIdsIn(project), ...usedElsewhere]);
  const unused = media.filter(item => !used.has(item.id) && !leftOut.includes(item));
  if (!unused.length) return null;
  return (
    <TidySection title="Not used in any project">
      <div className="tidy-grid">
        {unused.map(item => (
          <div key={item.id} title={item.label}>
            <MediaThumb item={item} />
            <span>{item.label}</span>
            <button className="tb" disabled={remove.isPending} onClick={() => remove.mutate(item.id)}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </TidySection>
  );
}
