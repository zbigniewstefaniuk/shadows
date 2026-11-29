/* A context menu shown from code at a point on screen (keyframes, clips, media), built on Base UI's Menu. */
import { Menu } from '@base-ui/react/menu';

/** a context-menu entry, or '-' for a separator */
export type MenuEntry =
  | '-'
  | { label: string; onClick?: () => void; danger?: boolean; shortcut?: string; disabled?: boolean };

/* context menu opened from code at the pointer (keyframes): a Base UI Menu anchored to a virtual point */
export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuEntry[];
  onClose: () => void;
}) {
  const anchor = { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) };
  return (
    <Menu.Root
      open
      onOpenChange={open => {
        if (!open) onClose();
      }}
    >
      <Menu.Portal>
        <Menu.Positioner
          className="cmenu-pos"
          anchor={anchor}
          side="bottom"
          align="start"
          sideOffset={2}
          collisionPadding={8}
        >
          <Menu.Popup className="cmenu">
            {items.map((entry, i) =>
              entry === '-' ? (
                <div key={i} className="sep" role="separator" />
              ) : (
                <Menu.Item
                  key={i}
                  className={'cm-item' + (entry.danger ? ' danger' : '')}
                  disabled={!!entry.disabled}
                  onClick={entry.onClick}
                >
                  <span>{entry.label}</span>
                  {entry.shortcut ? <kbd>{entry.shortcut}</kbd> : null}
                </Menu.Item>
              ),
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
