import { useEffect } from 'react';

function commitTypedValue({ target }: PointerEvent) {
  const field = document.activeElement;
  if (field instanceof HTMLInputElement && target instanceof Node && !field.contains(target)) field.blur();
}

export function useCommitBeforePress() {
  useEffect(() => {
    window.addEventListener('pointerdown', commitTypedValue, true);
    return () => window.removeEventListener('pointerdown', commitTypedValue, true);
  }, []);
}
