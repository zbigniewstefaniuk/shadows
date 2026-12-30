import { Component, createContext, use, type ReactNode } from 'react';
import { errMsg } from '../util.ts';

interface Crash {
  reason: string;
  retry: () => void;
}
interface CrashGuardProps {
  children: ReactNode;
  fallback: ReactNode;
}
type CrashGuardState = { state: 'working' } | { state: 'crashed'; reason: string };

const CrashContext = createContext<Crash | null>(null);

export function useCrash(): Crash {
  const crash = use(CrashContext);
  if (!crash) throw new Error('This part belongs in the fallback of a CrashGuard.');
  return crash;
}

export class CrashGuard extends Component<CrashGuardProps, CrashGuardState> {
  override state: CrashGuardState = { state: 'working' };

  static getDerivedStateFromError(error: unknown): CrashGuardState {
    return { state: 'crashed', reason: errMsg(error) };
  }

  retry = () => this.setState({ state: 'working' });

  override render() {
    if (this.state.state === 'working') return this.props.children;
    return <CrashContext value={{ reason: this.state.reason, retry: this.retry }}>{this.props.fallback}</CrashContext>;
  }
}
