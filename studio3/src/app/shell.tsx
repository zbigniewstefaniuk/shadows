import { Link, Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { savedBeforeLeaving } from '../store/persistence.ts';
import { FileDrop } from './file-drop.tsx';
import { Notices } from './notice-list.tsx';
import Toast from './toast.tsx';
import { useRememberedView } from './use-remembered-view.ts';

const holdUnsaved = (event: BeforeUnloadEvent) => {
  if (!savedBeforeLeaving()) event.preventDefault();
};

function useSaveOnLeave() {
  useEffect(() => {
    window.addEventListener('beforeunload', holdUnsaved);
    return () => window.removeEventListener('beforeunload', holdUnsaved);
  }, []);
}

export function Shell() {
  useSaveOnLeave();
  useRememberedView();
  return (
    <>
      <Outlet />
      <Toast />
      <FileDrop />
      <Notices />
    </>
  );
}

export function NothingHere() {
  return (
    <main className="recovery">
      <h1>There is no such page</h1>
      <Link to="/projects" className="tb prominent">
        All projects
      </Link>
    </main>
  );
}
