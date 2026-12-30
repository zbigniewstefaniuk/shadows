import { createFileRoute } from '@tanstack/react-router';
import { TrashPage } from '../ui/projects/TrashPage.tsx';

export const Route = createFileRoute('/_home/trash')({ component: TrashPage });
