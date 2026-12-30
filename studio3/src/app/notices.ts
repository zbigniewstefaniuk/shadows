import { Toast } from '@base-ui/react/toast';

export const notices = Toast.createToastManager();

export const reportProblem = (title: string, description: string) =>
  notices.add({ id: title, type: 'problem', title, description, timeout: 0, priority: 'high' });
