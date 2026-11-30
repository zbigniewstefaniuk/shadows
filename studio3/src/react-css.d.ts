// oxlint-disable-next-line unicorn/require-module-specifiers
export {};
declare module 'react' {
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
