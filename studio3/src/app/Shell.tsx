import { Link, Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { savedBeforeLeaving } from '../store/persistence.ts';
import { FileDrop } from './FileDrop.tsx';
import { Notices } from './Notices.tsx';
import Toast from './Toast.tsx';
import { useRememberedView } from './useRememberedView.ts';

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
