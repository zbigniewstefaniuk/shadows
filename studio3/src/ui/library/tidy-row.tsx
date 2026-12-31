import { studio } from '../../store.ts';

export function TidyRow({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <button className="tidy-row" onClick={() => studio().setView({ tidying: true })}>
      <i />
      <span>{count} to tidy up</span>
      <em>Review</em>
    </button>
  );
}
