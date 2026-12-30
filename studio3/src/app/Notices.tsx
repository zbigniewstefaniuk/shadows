import { Toast } from '@base-ui/react/toast';
import { NOTICE_MS } from '../constants.ts';
import { notices } from './notices.ts';

function NoticeList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map(toast => (
    <Toast.Root key={toast.id} toast={toast} className="notice">
      <Toast.Content className="notice-body">
        <Toast.Title className="notice-title" />
        <Toast.Description className="notice-text" />
        <Toast.Action className="tb prominent notice-action" />
      </Toast.Content>
      <Toast.Close className="notice-close" aria-label="Close this message">
        ×
      </Toast.Close>
    </Toast.Root>
  ));
}

export function Notices() {
  return (
    <Toast.Provider toastManager={notices} timeout={NOTICE_MS}>
      <Toast.Portal>
        <Toast.Viewport className="notices">
          <NoticeList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
