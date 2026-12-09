import { selectionActions } from './actions';
import { ArrangeMenu } from './ArrangeMenu';
import { ModeTitle } from '../ModeTitle';
import { PlayerList } from '../Players';
import { PlaytestChip } from '../playtests/PlaytestChip';
import { PlaytestNudge } from '../playtests/PlaytestNudge';
import { RecentMoves } from './RecentMoves';
import { useStore } from '../store';
import { RepositoryChip } from '../repository/RepositoryChip';
import { TableMenu } from './TableMenu';
import { TurnChip } from '../turns/TurnChip';
import { countForSeated } from './playerCount';
import { SeatedNudge } from './SeatedNudge';
import { moreItems, selectionButtons, type ButtonProps } from './toolbarItems';
import { sendTargets, toSurface } from '../table/surfaces';
import { fitWindow } from '../table/viewport';
import { IconButton } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Menu } from '../ui/Menu';

/**
 * The bar along the top. From left to right: the project and the switch to the
 * designer (for the host), the table and who is at it, what can be done with the
 * selected pieces, then undo and the recent moves, the rules, fit, help and a menu for the less
 * frequent things.
 */
export function Toolbar() {
  const status = useStore((s) => s.status);
  const host = useStore((s) => s.me?.host ?? false);
  return (
    <header className="toolbar table-toolbar">
      <ModeTitle mode="play" />
      <div className="table-and-players">
        <TableMenu />
        {host && <RepositoryChip />}
        <PlaytestChip />
        <TurnChip />
        <PlaytestNudge />
        <SeatedNudge />
        <span
          className={`status status-${status}`}
          title={`Connection: ${status}`}
          role="img"
          aria-label={`Connection: ${status}`}
        >
          {/* Online is the normal case; only say so in words when something is wrong. */}
          {status !== 'online' && status}
        </span>
        <PlayerList />
      </div>
      <SelectionButtons />
      <HistoryButtons />
      <div className="group" data-tour="help">
        <RulesButton />
        <IconButton
          icon="fit"
          label="Fit the table to the window"
          title="Fit the table to the window (0)"
          onClick={fitWindow}
        />
        <IconButton
          icon="help"
          label="Help"
          title="Help (?)"
          onClick={() => useStore.setState({ helpOpen: true })}
        />
        <MoreActions />
      </div>
    </header>
  );
}

/** Opens the rules and player aids beside the table, when the project has any. */
function RulesButton() {
  const has = useStore((s) => (s.view?.rules.length ?? 0) > 0);
  const open = useStore((s) => s.rulesOpen);
  if (!has) return null;
  return (
    <IconButton
      icon="book"
      label="Rules"
      title="Rules and player aids"
      aria-pressed={open}
      onClick={() => useStore.setState({ rulesOpen: !open })}
    />
  );
}

function HistoryButtons() {
  const canUndo = useStore((s) => s.canUndo);
  const canRedo = useStore((s) => s.canRedo);
  const send = useStore((s) => s.send);
  return (
    <div className="group history" data-tour="history">
      <IconButton
        icon="undo"
        label="Undo"
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => send({ type: 'undo' })}
      />
      <IconButton
        icon="redo"
        label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        disabled={!canRedo}
        onClick={() => send({ type: 'redo' })}
      />
      <RecentMoves />
    </div>
  );
}

/**
 * What can be done with the selected objects. Only the actions that apply are
 * shown, so the bar stays short: the common ones as icons, the rest in a menu after
 * them. The help lists all of them with their keys.
 */
function SelectionButtons() {
  // Re-render when the table or selection changes, since they decide which actions apply.
  useStore((s) => s.table);
  useStore((s) => s.selection);
  useStore((s) => s.players);
  const buttons = selectionButtons(selectionActions());
  // The rare ones wait in the menu only beside common ones, so a lone Lock still shows.
  const common = buttons.filter((button) => !button.rare);
  const shown = common.length ? common : buttons;
  const rare = common.length ? buttons.filter((button) => button.rare) : [];
  return (
    <>
      <div
        className="group selection"
        data-tour="selection"
        role="group"
        aria-label="Selected pieces"
      >
        {shown.length ? (
          shown.map((button) => <ToolButton key={button.label} {...button} />)
        ) : (
          <span className="muted hint">Select a piece to see what you can do with it</span>
        )}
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
    </>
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

/** The things done now and then: print, invite, playtest and start over. */
function MoreActions() {
  const view = useStore((s) => s.view);
  const host = useStore((s) => s.me?.host ?? false);
  const recording = useStore((s) => !!s.playtest);
  const seated = useStore((s) => s.view && s.table && countForSeated(s.view, s.table));
  // The menu offers to start turns only while nobody keeps them.
  useStore((s) => !!s.table?.turn);
  return (
    <Menu
      label="More"
      button={{ kind: 'icon', icon: 'more' }}
      items={moreItems(view, host, recording, seated)}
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
