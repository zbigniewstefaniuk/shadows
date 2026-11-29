/* A collapsible inspector section (Base UI Collapsible) with an optional accessory on the right of its header. */
import type { ReactNode } from 'react';
import { Collapsible } from '@base-ui/react/collapsible';
import { I } from './icons.tsx';

/* disclosure group */
export function Section({
  title,
  children,
  initiallyOpen = true,
  right = null,
}: {
  title: ReactNode;
  children: ReactNode;
  initiallyOpen?: boolean;
  right?: ReactNode;
}) {
  return (
    <Collapsible.Root className="section" defaultOpen={initiallyOpen}>
      <Collapsible.Trigger className="sh">
        <svg className="chev" viewBox="0 0 16 16">
          <path d={I.chev} fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
        <span className="sh-title">{title}</span>
        {right}
      </Collapsible.Trigger>
      <Collapsible.Panel className="sb">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}
