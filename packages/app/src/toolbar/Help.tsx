import { useStore } from '../store';
import { takeTableTour } from '../tour/tableTour';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

const SHORTCUTS: [string, string][] = [
  ['Drag', 'Move a piece, or take the top card off a pile'],
  ['Drag onto a pile', 'Put cards or tiles on top of it'],
  ['Drag near a board spot', 'Snap into it; pieces on a board move with the board'],
  ['Drag a card in a fan or spread', 'Take that card out of the pile'],
  ['Shift + drag, or right-drag, a pile', 'Move the whole pile'],
  ['Click / Shift + click', 'Select / add to the selection'],
  ['Click a piece in a group', 'Pick which of the pieces sharing that spot to take'],
  ['Click a box on a score sheet', 'Stamp it, or write in it; right-click to erase it'],
  ['Shift + drag on the table', 'Select everything in a box'],
  ['Drag on the table', 'Pan'],
  ['Wheel', 'Zoom (over a counter: change its number)'],
  ['Double-click', 'Flip a card, or roll a die'],
  ['Drag onto your hand', 'Keep cards hidden from the other players, along the bottom'],
  ['Drag out of your hand', 'Play a card face up; hold Alt to play it face down'],
  ['Double-click in your hand', 'Play that card into the middle of the view'],
  ['Drag the top edge of your hand', 'Make it taller or shorter; double-click the edge to reset'],
  ['Drag onto another tile or a chip', 'On a table with surfaces: move pieces to that surface'],
  ['Point at a piece', 'It lights up, and the keys below act on it without selecting it'],
  [
    'Hold Space',
    'Show the piece under the pointer large, with what lies on it; a quick tap keeps it open',
  ],
  ['Alt + click, or P', 'Point at that spot: everyone sees a ripple in your colour for a moment'],
  ['G', 'Snap to a 10 mm grid when dropping pieces at a free spot, or stop'],
  ['H', 'Shrink your hand to a bubble in the corner, or open it again'],
  ['M', 'Switch to the designer, and back again (the host only)'],
  ['N', 'While a playtest is recorded: add a note about what you noticed'],
  ['F', 'Flip'],
  ['Q / E', 'Rotate left / right'],
  [
    'D',
    'Draw the top card of the selected pile; with Shift, choose how many, from the top or the bottom',
  ],
  ['S', 'Shuffle the selected pile'],
  ['K', 'Look through the selected pile in private, then take cards or put them back in order'],
  ['V', 'Show the selected pile as a pile, a fan or spread out'],
  ['R', 'Roll the selected dice'],
  ['+ / −', 'Change the selected counters'],
  ['L', 'Lock or unlock'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / redo your own last move'],
  ['0', 'Fit the table to the window'],
  ['1 … 9', 'On a table with surfaces: show that tile on its own, or go back'],
  [
    'Esc',
    'Close the magnifier, the group list or a stamp list, leave a focused tile, or clear the selection',
  ],
];

/** The mouse and keyboard controls of the table. */
export function Help() {
  const close = () => useStore.setState({ helpOpen: false });
  return (
    <Dialog
      title="Playing on the table"
      size="lg"
      onClose={close}
      actions={
        <Button
          icon="help"
          onClick={() => {
            close();
            takeTableTour();
          }}
        >
          Take the tour
        </Button>
      }
    >
      <table className="help-keys">
        <tbody>
          {SHORTCUTS.map(([keys, what]) => (
            <tr key={keys}>
              <th>{keys}</th>
              <td>{what}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Every change is saved to the project&apos;s <code>tables/</code> folder as you play.
      </p>
    </Dialog>
  );
}
