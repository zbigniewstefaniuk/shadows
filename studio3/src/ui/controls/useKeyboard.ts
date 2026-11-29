/* The window-wide keyboard shortcut hook. */
import { useEffect, useEffectEvent } from 'react';

/** global shortcuts: `map` returns the action for a key press (or nothing); typing in fields is left alone */
export function useKeyboard(map: (e: KeyboardEvent) => (() => void) | null | undefined) {
  /* an Effect Event always sees the latest `map`, so the listener is attached once instead of on every render */
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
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
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
