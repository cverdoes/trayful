// Switching between the designer and the table, which the host goes back and forth
// between while prototyping: adjust a piece, play with it, adjust it again. The
// Playtests page beside them looks back at the games recorded at the table.
import { useEffect } from 'react';
import { settle } from './design/store';
import { showMode, type Mode } from './route';
import { useStore } from './store';
import { piecesOfType, typeOfSelection } from './table/byType';

/** Opens the designer, on the component of the selected piece if one is selected. */
export function openDesign(): void {
  const { table, selection } = useStore.getState();
  const type = table && typeOfSelection(table, selection);
  leaveTable();
  showMode('design', type);
}

/** Opens the Playtests page, saving the component shown in the designer first. */
export function openPlaytests(): void {
  void settle();
  leaveTable();
  showMode('playtests');
}

/** Switches to a mode from the switch in the bar along the top. */
export function switchMode(to: Mode): void {
  if (to === 'design') openDesign();
  else if (to === 'play') openPlay();
  else openPlaytests();
}

/** What was open on the table belongs to it; another mode starts clean. */
function leaveTable(): void {
  useStore.setState({
    magnifier: undefined,
    groupPick: undefined,
    markPick: undefined,
    hovered: undefined,
    hoveredPiece: undefined,
    helpOpen: false,
    inviteOpen: false,
  });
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

/**
 * M (for mode) switches between the table and the designer: the table's keys listen
 * for it (toolbar/keyboard.ts), and usePlayKey in the designer. It takes no Ctrl, Cmd
 * or Alt, which belong to the browser, and no key held down, which would switch back
 * and forth.
 */
export function isModeKey(
  press: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat' | 'isComposing'>,
): boolean {
  const modified = press.ctrlKey || press.metaKey || press.altKey;
  return press.key.toLowerCase() === 'm' && !modified && !press.repeat && !press.isComposing;
}

/** Whether a key press lands in something that takes typing, where M is a letter. */
function typingInto(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select'))
  );
}

/** In the designer: M goes back to the table, unless the host is typing. */
export function usePlayKey(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || typingInto(e.target) || !isModeKey(e)) return;
      e.preventDefault();
      openPlay();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
