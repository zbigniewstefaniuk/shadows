/* The window-wide keyboard shortcut hook. */
import { useEffect } from 'react';

/** global shortcuts: `map` returns the action for a key press (or nothing); typing in fields is left alone */
export function useKeyboard(map: (e: KeyboardEvent) => (() => void) | null | undefined) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null,
        tag = el?.tagName,
        role = el?.getAttribute('role');
      if (
        (el instanceof HTMLInputElement && el.type !== 'range' && el.type !== 'checkbox') ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT'
      )
        return;
      if (role === 'slider' || role === 'option' || role === 'menuitem' || role === 'combobox') return;
      const action = map(e);
      if (action) {
        e.preventDefault();
        action();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });
}
