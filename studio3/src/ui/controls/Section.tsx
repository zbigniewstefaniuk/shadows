import type { ReactNode } from 'react';
import { Collapsible } from '@base-ui/react/collapsible';
import { icons } from './icons.tsx';

export function Section({
  title,
  children,
  initiallyOpen = true,
  right = null,
  open,
  onOpenChange,
  id,
}: {
  title: ReactNode;
  children: ReactNode;
  initiallyOpen?: boolean;
  right?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  id?: string;
}) {
  return (
    <Collapsible.Root
      className="section"
      id={id}
      {...(open === undefined ? { defaultOpen: initiallyOpen } : { open, onOpenChange })}
    >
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
