import type { ReactNode } from 'react';
import { Collapsible } from '@base-ui/react/collapsible';
import { useStudio } from '../../store.ts';
import { icons } from './icons.tsx';

export function Section({
  title,
  children,
  initiallyOpen = true,
  right = null,
  open,
  onOpenChange,
  id,
  remember,
}: {
  title: ReactNode;
  children: ReactNode;
  initiallyOpen?: boolean;
  right?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  id?: string;
  remember?: string;
}) {
  const remembered = useStudio(s => (remember ? s.view.sectionsOpen?.[remember] : undefined));
  const setView = useStudio(s => s.setView);
  const state = remember
    ? {
        open: remembered ?? initiallyOpen,
        onOpenChange: (next: boolean) =>
          setView({ sectionsOpen: { ...useStudio.getState().view.sectionsOpen, [remember]: next } }),
      }
    : open === undefined
      ? { defaultOpen: initiallyOpen }
      : { open, onOpenChange };
  return (
    <Collapsible.Root className="section" id={id} {...state}>
      <Collapsible.Trigger className="sh">
        <svg className="chev" viewBox="0 0 16 16">
          <path d={icons.chev} fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span className="sh-title">{title}</span>
        {right}
      </Collapsible.Trigger>
      <Collapsible.Panel className="sb">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}
