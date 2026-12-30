import { useLayoutEffect, useRef, type RefObject } from 'react';

export function useScrollLeft(bodyRef: RefObject<HTMLElement | null>) {
  const scrollRef = useRef(0);
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const read = () => {
      scrollRef.current = body.scrollLeft;
    };
    read();
    body.addEventListener('scroll', read, { passive: true });
    return () => body.removeEventListener('scroll', read);
  }, [bodyRef]);
  return scrollRef;
}
