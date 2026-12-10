// The bar of piece actions: it slides out under the toolbar while pieces are
// selected, and slides away again when nothing is, so the toolbar keeps its room
// for the table, the players and the buttons that are always there.
import { selectionActions } from './actions';
import { ArrangeMenu } from './ArrangeMenu';
import { useStore } from '../store';
import { selectionButtons, type ButtonProps } from './toolbarItems';
import { sendTargets, toSurface } from '../table/surfaces';
import { IconButton } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';

/**
 * What can be done with the selected objects. Only the actions that apply are
 * shown: the common ones as icons, the rest in a menu after them. The help lists
 * all of them with their keys.
 */
export function PieceBar() {
  // Re-render when the table or selection changes, since they decide which actions apply.
  useStore((s) => s.table);
  useStore((s) => s.players);
  const selection = useStore((s) => s.selection);
  const buttons = selectionButtons(selectionActions());
  const open = selection.length > 0 && buttons.length > 0;
  // The rare ones wait in the menu only beside common ones, so a lone Lock still shows.
  const common = buttons.filter((button) => !button.rare);
  const shown = common.length ? common : buttons;
  const rare = common.length ? buttons.filter((button) => button.rare) : [];
  return (
    <div className={open ? 'piece-bar open' : 'piece-bar'} inert={!open}>
      {open && (
        <>
          <div className="selection" role="group" aria-label="Selected pieces">
            {shown.map((button) => (
              <ToolButton key={button.label} {...button} />
            ))}
          </div>
          {/* Outside the scrolling row of actions, so their lists are not cut off. */}
          {rare.length > 0 && (
            <Menu
              label="More for the selection"
              button={{ kind: 'icon', icon: 'down' }}
              align="start"
              items={rare.map((button) => ({
                label: button.label,
                icon: button.icon,
                hint: tipOf(button),
                onSelect: () => button.onClick?.(),
              }))}
            />
          )}
          <ArrangeMenu />
          <SendTo />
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

/** On a table with surfaces: sends the selected pieces to free room on another surface. */
function SendTo() {
  const table = useStore((s) => s.table);
  const selection = useStore((s) => s.selection);
  const command = useStore((s) => s.command);
  const { ids, to } = table ? sendTargets(table, selection) : { ids: [], to: [] };
  if (to.length === 0) return null;
  return (
    <Menu
      label="Send to"
      button={{ kind: 'icon', icon: 'move' }}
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

/** An icon button for an action on the selection; its tooltip names it, with its key. */
function ToolButton(button: Readonly<ButtonProps>) {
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
    </button>
  );
}
