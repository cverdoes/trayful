// Switching between the designer and the table, which the host goes back and forth
// between while prototyping: adjust a piece, play with it, adjust it again.
import { settle } from './design/store';
import { showMode } from './route';
import { useStore } from './store';
import { piecesOfType, typeOfSelection } from './table/byType';

/** Opens the designer, on the component of the selected piece if one is selected. */
export function openDesign(): void {
  const { table, selection } = useStore.getState();
  const type = table && typeOfSelection(table, selection);
  // What was open on the table belongs to it; the designer starts clean.
  useStore.setState({
    magnifier: undefined,
    groupPick: undefined,
    markPick: undefined,
    hovered: undefined,
    hoveredPiece: undefined,
    helpOpen: false,
    inviteOpen: false,
  });
  showMode('design', type);
}

/**
 * Back to the table. The component shown is saved straight away rather than a moment
 * later, so the table shows the latest change. With `type`, its pieces are selected.
 */
export function openPlay(type?: string): void {
  void settle();
  const { table, select } = useStore.getState();
  if (type && table) select(piecesOfType(table, type));
  showMode('play');
}
