import { useEffect, useEffectEvent } from 'react';

export function useKeyboard(map: (e: KeyboardEvent) => (() => void) | null | undefined) {
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    const el = e.target instanceof Element ? e.target : null;
    const tag = el?.tagName;
    const role = el?.getAttribute('role');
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
