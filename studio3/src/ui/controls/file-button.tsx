import { useRef, type ReactNode } from 'react';

export function FileButton({
  accept,
  disabled,
  onPick,
  className = 'tb',
  children,
}: {
  accept: string;
  disabled: boolean;
  onPick: (file: File) => void;
  className?: string;
  children: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onPick(file);
        }}
      />
    </>
  );
}
