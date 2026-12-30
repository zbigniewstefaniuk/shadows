import { createRootRoute } from '@tanstack/react-router';
import { RecoveryScreen } from '../app/recovery-screen.tsx';
import { NothingHere, Shell } from '../app/shell.tsx';

export const Route = createRootRoute({
  component: Shell,
  errorComponent: RecoveryScreen,
  notFoundComponent: NothingHere,
});
