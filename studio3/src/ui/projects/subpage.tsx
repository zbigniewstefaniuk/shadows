import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { APP_NAME } from '../../constants.ts';
import { Icon, icons } from '../controls/icons.tsx';

export function Subpage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="home-subpage">
      <title>{`${title} · ${APP_NAME}`}</title>
      <Link to="/projects" className="tb">
        <Icon d={icons.chev} style={{ transform: 'rotate(90deg)' }} /> All projects
      </Link>
      <h2 className="home-heading">{title}</h2>
      {children}
    </section>
  );
}
