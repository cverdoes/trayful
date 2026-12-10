import { setupToRepeat, type ProjectView, type TableView } from '@trayful/core';
import type { Actions } from './actions';
import { startRecording } from '../playtests/PlaytestChip';
import { saveAsSetup } from './saveSetup';
import { GRID_MM, saveSoftGrid } from '../table/softGrid';
import { go } from '../route';
import { useStore } from '../store';
import { takeTableTour } from '../tour/tableTour';
import { startTurns } from '../turns/turns';
import { confirm, fill } from '../ui/dialogs';
import { countChoices, countedSetup, playersText } from './playerCount';
import type { IconName } from '../ui/Icon';
import type { MenuItem } from '../ui/Menu';

/**
 * An action on the selection: its name, what its tooltip adds, its key, its icon, and
 * what it does. On the bar it shows its icon, and its name beside it when there is room.
 */
export interface ButtonProps {
  label: string;
  title?: string;
  keys?: string;
  icon: IconName;
  /** Whether it is used now and then, so it waits in the menu of further actions. */
  rare?: boolean;
  /** Without one the button is disabled. */
  onClick?: () => void;
}

/** The buttons for the actions that apply to the selection, in a fixed order. */
export function selectionButtons(actions: Actions): ButtonProps[] {
  const all: ButtonProps[] = [
    { label: 'Flip', keys: 'F', icon: 'flip', onClick: actions.flip },
    {
      label: 'Rotate left',
      keys: 'Q',
      icon: 'rotateLeft',
      onClick: actions.rotateLeft,
    },
    {
      label: 'Rotate right',
      keys: 'E',
      icon: 'rotateRight',
      onClick: actions.rotateRight,
    },
    {
      label: 'Draw',
      title: 'Draw; hold Shift to draw several, or from the bottom',
      keys: 'D',
      icon: 'draw',
      onClick: actions.draw,
    },
    {
      label: 'Deal…',
      title: "Deal cards from the pile into everyone's hands",
      icon: 'hand',
      rare: true,
      onClick: actions.deal,
    },
    { label: 'Shuffle', keys: 'S', icon: 'shuffle', onClick: actions.shuffle },
    {
      label: 'Look…',
      title: 'Look through the pile without the others seeing the cards',
      keys: 'K',
      icon: 'eye',
      rare: true,
      onClick: actions.look,
    },
    {
      label: actions.layoutLabel,
      title: `${actions.layoutLabel} the pile`,
      keys: 'V',
      icon: actions.layoutLabel === 'Pile' ? 'layers' : 'fan',
      rare: true,
      onClick: actions.layout,
    },
    { label: 'Roll', keys: 'R', icon: 'dice', onClick: actions.roll },
    { label: 'Decrease', keys: '-', icon: 'minus', onClick: actions.decrement },
    { label: 'Increase', keys: '+', icon: 'plus', onClick: actions.increment },
    {
      label: actions.lockLabel,
      keys: 'L',
      icon: actions.lockLabel === 'Lock' ? 'lock' : 'unlock',
      rare: true,
      onClick: actions.lock,
    },
  ];
  return all.filter((button) => button.onClick);
}

/**
 * The things done now and then, for the More menu. Only the host prints, invites and
 * starts a playtest, which `recording` says is running already. `seated` is the count
 * to set the table up again for the players sitting at it, when that differs.
 */
export function moreItems(
  view: ProjectView | undefined,
  host: boolean,
  recording = false,
  seated?: number,
): MenuItem[] {
  const items: MenuItem[] = [];
  if (host && view) {
    const at = { project: view.project, table: view.table };
    items.push(
      {
        label: 'Print and export',
        icon: 'printer',
        hint: 'Components at real size, on the paper of your choice',
        onSelect: () => go({ ...at, print: true }),
      },
      {
        label: 'Invite players…',
        icon: 'userPlus',
        hint: 'Invite players to this table',
        onSelect: () => useStore.setState({ inviteOpen: true }),
      },
      {
        label: 'Start playtest',
        icon: 'record',
        hint: recording
          ? 'A playtest is being recorded at this table'
          : 'Record every move at this table, who comes and goes, and which components are played',
        disabled: recording,
        onSelect: () => startRecording(at),
      },
      {
        label: 'Save as setup…',
        icon: 'download',
        hint: 'Keep the table as it lies now as a setup, to start new tables from',
        onSelect: () => void saveAsSetup(at),
      },
    );
  }
  const { softGrid: grid, table } = useStore.getState();
  items.push({
    label: grid ? 'Turn the grid off' : 'Snap to a grid',
    icon: 'grid',
    hint: `Pieces dropped at a free spot land on a ${GRID_MM} mm grid, so rows line up (G)`,
    onSelect: toggleSoftGrid,
    separated: items.length > 0,
  });
  if (table && !table.turn) {
    items.push({
      label: 'Start turns',
      icon: 'right',
      hint: 'Show whose turn it is and the round. Only a reminder: anyone can still move at any time',
      onSelect: startKeepingTurns,
    });
  }
  items.push({
    label: 'Start over…',
    icon: 'restart',
    hint: 'Start this table over',
    onSelect: () => void startOver(),
  });
  if (seated !== undefined) {
    items.push({
      label: `Set up for the ${playersText(seated)} here`,
      icon: 'restart',
      hint: 'Start over for the players sitting at the table, keeping their seats',
      onSelect: () => void setUpForSeated(seated),
    });
  }
  items.push({
    label: 'Take the tour',
    icon: 'help',
    hint: 'A short tour of the table, one part at a time',
    onSelect: takeTableTour,
    separated: true,
  });
  return items;
}

/** Starts keeping turns, with whoever is at the table when the item is picked. */
function startKeepingTurns(): void {
  const { table, players, command } = useStore.getState();
  if (table) command(startTurns(table, players));
}

/** Starts the table over for the players sitting at it, after asking. */
export async function setUpForSeated(players: number, ask = true): Promise<void> {
  const yes =
    !ask ||
    (await confirm({
      title: `Set up for ${playersText(players)}?`,
      text: 'The table starts again from the project files for the players sitting at it, who keep their seats. You can undo this.',
      action: 'Set up',
    }));
  if (yes) useStore.getState().send({ type: 'reset', players });
}

async function startOver(): Promise<void> {
  const { view, table, send } = useStore.getState();
  const setup = view && table && startOverSetup(view, table);
  const from = setup ? `, set up as "${setup}"` : '';
  const question = {
    title: 'Start this table over?',
    text: `The table starts again from the project files${from}. You can undo this.`,
    action: 'Start over',
  };
  const counted = view && table && countedSetup(view, table);
  if (!counted) {
    if (await confirm(question)) send({ type: 'reset' });
    return;
  }
  const options = countChoices(counted.setup.players);
  const field = { name: 'players', label: 'Players', value: String(counted.players), options };
  const answers = await fill({ ...question, fields: [field] });
  if (answers) send({ type: 'reset', players: Number(answers.players) });
}

/** The name of the setup Start over uses: the table's own, else the project's default. */
function startOverSetup(view: ProjectView, table: TableView): string | undefined {
  const { setup = view.setup } = setupToRepeat(
    table,
    view.setups.map((s) => s.id),
  );
  return setup ? (view.setups.find((s) => s.id === setup)?.name ?? setup) : undefined;
}

/** Turns the soft grid on or off in this browser, and says which. */
export function toggleSoftGrid(): void {
  const on = !useStore.getState().softGrid;
  saveSoftGrid(on);
  useStore.setState({
    softGrid: on,
    activity: {
      name: on ? 'Grid on' : 'Grid off',
      text: on
        ? `pieces you drop at a free spot land on a ${GRID_MM} mm grid.`
        : 'pieces land where you drop them.',
      agent: false,
      at: Date.now(),
    },
  });
}
