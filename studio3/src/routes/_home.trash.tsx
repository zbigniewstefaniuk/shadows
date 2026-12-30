import { createFileRoute } from '@tanstack/react-router';
import { TrashPage } from '../ui/projects/trash-page.tsx';

export const Route = createFileRoute('/_home/trash')({ component: TrashPage });
