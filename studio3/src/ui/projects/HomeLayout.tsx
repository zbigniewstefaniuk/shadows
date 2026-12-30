import { useMutationState } from '@tanstack/react-query';
import { Link, Outlet } from '@tanstack/react-router';
import { APP_NAME } from '../../constants.ts';
import { useStudio } from '../../store.ts';
import { Icon, icons } from '../controls/icons.tsx';

export function HomeLayout() {
  return (
    <main className="home">
      <title>{APP_NAME}</title>
      <header className="home-bar">
        <BackToEditor />
        <h1 className="home-title">
          <i className="brand-mark" /> {APP_NAME} · Projects
        </h1>
      </header>
      <div className="home-body">
        <WorkUnderway />
        <Outlet />
      </div>
    </main>
  );
}

function BackToEditor() {
  const open = useStudio(s => s.project?.meta);
  if (!open) return <span />;
  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: open.id }}
      className="tb"
      title="Back to the project you were editing"
    >
      <Icon d={icons.chev} style={{ transform: 'rotate(90deg)' }} /> {open.name}
    </Link>
  );
}

function WorkUnderway() {
  const doing = useMutationState({
    filters: { status: 'pending' },
    select: mutation => mutation.options.meta?.doing,
  });
  return doing.length > 0 && <p className="home-status">{doing.at(-1)}</p>;
}
