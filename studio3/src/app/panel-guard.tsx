import type { ReactNode } from 'react';
import { CrashGuard, useCrash } from './crash-guard.tsx';

interface PanelProps {
  name: string;
  className: string;
}

function PanelCrash({ name, className }: PanelProps) {
  const { reason, retry } = useCrash();
  return (
    <div className={`${className} panel-crash`} role="alert">
      <b>{name} stopped working</b>
      <span>{reason}</span>
      <button className="tb prominent" onClick={retry}>
        Show it again
      </button>
    </div>
  );
}

export function PanelGuard({ children, ...panel }: PanelProps & { children: ReactNode }) {
  return <CrashGuard fallback={<PanelCrash {...panel} />}>{children}</CrashGuard>;
}
