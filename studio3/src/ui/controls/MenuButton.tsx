/* A toolbar button that pulls down a Base UI Menu of actions, each with an optional dimmed description. */
import type { ReactNode } from 'react';
import { Menu } from '@base-ui/react/menu';

export interface MenuButtonItem {
  label: string;
  description?: string;
  onClick: () => void;
}

/* pull-down menu button */
export function MenuButton({
  label,
  items,
  className = 'tb',
}: {
  label: ReactNode;
  items: MenuButtonItem[];
  className?: string;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger className={className}>{label}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="cmenu-pos" side="bottom" align="start" sideOffset={4}>
          <Menu.Popup className="cmenu">
            {items.map(item => (
              <Menu.Item key={item.label} className="cm-item" onClick={item.onClick}>
                <span>{item.label}</span>
                {item.description ? <kbd>{item.description}</kbd> : null}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
