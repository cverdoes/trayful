import { ModeTitle } from '../ModeTitle';
import { PlayerList } from '../Players';
import { PlaytestChip } from '../playtests/PlaytestChip';
import { PlaytestNudge } from '../playtests/PlaytestNudge';
import { PieceBar } from './PieceBar';
import { RecentMoves } from './RecentMoves';
import { useStore } from '../store';
import { RepositoryChip } from '../repository/RepositoryChip';
import { TableMenu } from './TableMenu';
import { TurnChip } from '../turns/TurnChip';
import { countForSeated } from './playerCount';
import { SeatedNudge } from './SeatedNudge';
import { moreItems } from './toolbarItems';
import { fitWindow } from '../table/viewport';
import { IconButton } from '../ui/Button';
import { Menu } from '../ui/Menu';

/**
 * The bar along the top. From left to right: the project and the switch to the
 * designer (for the host), the table and who is at it, then undo and the recent
 * moves, the rules, fit, help and a menu for the less frequent things. What can be
 * done with the selected pieces is in a bar of its own under it.
 */
export function Toolbar() {
  const status = useStore((s) => s.status);
  const host = useStore((s) => s.me?.host ?? false);
  return (
    <>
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
      <PieceBar />
    </>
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
