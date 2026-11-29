/* CSS custom properties in style props: style={{ '--tlh': '340px' }} */
// oxlint-disable-next-line unicorn/require-module-specifiers -- makes this file a module, so the block below augments React
export {};
declare module 'react' {
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
