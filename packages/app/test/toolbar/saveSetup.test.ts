import { afterEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../../src/store';
import { saveAsSetup } from '../../src/toolbar/saveSetup';
import { useDialogs, type Answers } from '../../src/ui/dialogs';

const at = { project: 'harvest-moon', table: 'table-1' };

/** Answers the dialog open now: a form with its answers, or a question with yes or no. */
async function answer(reply: Answers | boolean | undefined): Promise<void> {
  await vi.waitFor(() => expect(useDialogs.getState().open).toBeDefined());
  const open = useDialogs.getState().open!;
  if (open.kind === 'form') open.answer(reply as Answers | undefined);
  else if (open.kind === 'confirm') open.answer(reply === true);
}

function respond(...replies: [number, unknown][]) {
  const fetch = vi.fn((_url: string, _init: RequestInit) => {
    const [status, body] = replies.shift()!;
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
  useStore.setState({ activity: undefined, error: undefined });
});

describe('saveAsSetup', () => {
  it('saves under the name given and says where', async () => {
    const fetch = respond([200, { id: 'opening', file: 'setups/opening.yaml', inHands: 2 }]);
    const saving = saveAsSetup(at);
    await answer({ answer: 'Opening' });
    await saving;
    expect(JSON.parse(fetch.mock.calls[0]![1].body as string)).toEqual({
      ...at,
      name: 'Opening',
      replace: false,
    });
    expect(useStore.getState().activity?.text).toBe(
      'the table as setups/opening.yaml; the 2 cards in hands stay out.',
    );
  });

  it('asks before replacing a setup, and leaves it when told no', async () => {
    const fetch = respond(
      [409, { error: 'There is already a setup "opening".' }],
      [200, { id: 'opening', file: 'setups/opening.yaml', inHands: 0 }],
    );
    const replacing = saveAsSetup(at);
    await answer({ answer: 'Opening' });
    await answer(true);
    await replacing;
    expect(JSON.parse(fetch.mock.calls[1]![1].body as string)).toMatchObject({ replace: true });
    expect(useStore.getState().activity?.text).toBe('the table as setups/opening.yaml.');

    respond([409, { error: 'There is already a setup "opening".' }]);
    useStore.setState({ activity: undefined });
    const keeping = saveAsSetup(at);
    await answer({ answer: 'Opening' });
    await answer(false);
    await keeping;
    expect(useStore.getState().activity).toBeUndefined();
  });

  it('shows why a save was refused', async () => {
    respond([400, { error: 'That change would break the project' }]);
    const saving = saveAsSetup(at);
    await answer({ answer: 'Broken' });
    await saving;
    expect(useStore.getState().error?.message).toBe('That change would break the project');
  });
});
