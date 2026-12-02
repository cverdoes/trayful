// Notes during a playtest: anyone at the table writes down what they noticed, about
// the pieces they have selected, and the note goes into the playtest's log.
import { useStore } from '../store';
import { ask } from '../ui/dialogs';

/** Asks for a note and sends it, about the selected pieces. Nothing while no playtest runs. */
export async function addNote(): Promise<void> {
  const { playtest, selection } = useStore.getState();
  if (!playtest) return;
  const pieces = selection.length === 1 ? 'piece' : `${selection.length} pieces`;
  const about = selection.length ? ` It will be about the ${pieces} you selected.` : '';
  const text = await ask({
    title: 'Add a note',
    text: `What did you notice? The note goes into the playtest's record for the designer.${about}`,
    label: 'Note',
    action: 'Add note',
  });
  if (!text) return;
  const { send } = useStore.getState();
  send({ type: 'note', text, ...(selection.length ? { about: selection } : {}) });
  useStore.setState({
    activity: { name: 'You', text: 'added a note to the playtest', agent: false, at: Date.now() },
  });
}
