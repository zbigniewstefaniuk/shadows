import { createRootRoute } from '@tanstack/react-router';
import { RecoveryScreen } from '../app/RecoveryScreen.tsx';
import { NothingHere, Shell } from '../app/Shell.tsx';

export const Route = createRootRoute({
  component: Shell,
  errorComponent: RecoveryScreen,
  notFoundComponent: NothingHere,
});
