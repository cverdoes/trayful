// The bar of piece actions: it slides out under the toolbar while pieces are
// selected, and slides away again when nothing is, so the toolbar keeps its room
// for the table, the players and the buttons that are always there.
import { toSurface } from '@trayful/core';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { selectionActions } from './actions';
import { ArrangeMenu } from './ArrangeMenu';
import { useStore } from '../store';
import { selectionButtons, type ButtonProps } from './toolbarItems';
import { sendTargets } from '../table/surfaces';
import { IconButton } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';

/**
 * What can be done with the selected objects. Only the actions that apply are
 * shown, all of them as buttons in a fixed order. They say their names when the
 * bar has room for them, and are only icons when it has not; a narrow bar
 * scrolls them. The help lists all of them with their keys.
 */
export function PieceBar() {
  // Re-render when the table or selection changes, since they decide which actions apply.
  useStore((s) => s.table);
  useStore((s) => s.players);
  const selection = useStore((s) => s.selection);
  const buttons = selectionButtons(selectionActions());
  const open = selection.length > 0 && buttons.length > 0;
  const bar = useRef<HTMLDivElement>(null);
  const compact = useCompact(bar, buttons.map((button) => button.label).join());
  const named = open && !compact;
  return (
    <div ref={bar} className={open ? 'piece-bar open' : 'piece-bar'} inert={!open}>
      {open && (
        <>
          <div className="selection" role="group" aria-label="Selected pieces">
            {buttons.map((button) => (
              <ToolButton key={button.label} named={named} {...button} />
            ))}
          </div>
          <ArrangeMenu named={named} />
          <SendTo named={named} />
          <span className="piece-bar-end">
            <IconButton
              icon="x"
              label="Clear the selection"
              title="Clear the selection (Esc)"
              onClick={() => useStore.getState().select([])}
            />
          </span>
        </>
      )}
    </div>
  );
}

/**
 * Whether the bar is too narrow for the names of its actions. Each new set of
 * actions is tried with their names first; they go when the bar overflows, and
 * are tried again once the bar is wider than it was then.
 */
function useCompact(bar: RefObject<HTMLDivElement | null>, actions: string): boolean {
  const [compactFor, setCompactFor] = useState<string>();
  const narrowest = useRef(0);
  useLayoutEffect(() => {
    const element = bar.current;
    if (!element) return;
    const check = () => {
      if (compactFor === actions) {
        if (element.clientWidth > narrowest.current) setCompactFor(undefined);
      } else if (overflows(element)) {
        narrowest.current = element.clientWidth;
        setCompactFor(actions);
      }
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [bar, actions, compactFor]);
  return compactFor === actions;
}

/** Whether the bar, or its row of actions, has more in it than it shows. */
function overflows(bar: HTMLElement): boolean {
  const row = bar.querySelector('.selection');
  return bar.scrollWidth > bar.clientWidth || (row !== null && row.scrollWidth > row.clientWidth);
}

/** On a table with surfaces: sends the selected pieces to free room on another surface. */
function SendTo({ named }: Readonly<{ named: boolean }>) {
  const table = useStore((s) => s.table);
  const selection = useStore((s) => s.selection);
  const command = useStore((s) => s.command);
  const { ids, to } = table ? sendTargets(table, selection) : { ids: [], to: [] };
  if (to.length === 0) return null;
  return (
    <Menu
      label="Send to"
      button={
        named
          ? { kind: 'secondary', icon: 'move', text: 'Send to' }
          : { kind: 'icon', icon: 'move' }
      }
      align="start"
      items={to.map((surface) => ({
        label: surface.name,
        onSelect: () => command({ type: 'move', ids, to: toSurface(surface.id) }),
      }))}
    />
  );
}

/** What an action's tooltip says: its name, or what it does, and its key. */
function tipOf({ label, title, keys }: ButtonProps): string {
  return [title ?? label, keys && `(${keys})`].filter(Boolean).join(' ');
}

/** A button for an action on the selection: its icon, and its name when `named`. Its tooltip names it, with its key. */
function ToolButton({ named, ...button }: Readonly<ButtonProps & { named: boolean }>) {
  return (
    <button
      type="button"
      className="ui-icon-button"
      title={tipOf(button)}
      aria-label={button.label}
      disabled={!button.onClick}
      onClick={button.onClick}
    >
      <Icon name={button.icon} size={20} />
      {named && <span className="piece-bar-label">{button.label}</span>}
    </button>
  );
}
