// The player kit in the inspector: whether the component being designed is part of
// it, with how many of it each player gets. The colours the kits are made in are
// the project's, marked on the Assets page; membership is the component's
// inventory, which the Inventory page shows too.
import { usesPlayer, type ComponentType, type KitColor } from '@trayful/formats/browser';
import { useEffect, useRef, useState } from 'react';
import { showDesignPage } from '../../route';
import { useStore } from '../../store';
import { Button } from '../../ui/Button';
import { fetchTray, saveTray } from '../api';
import { projectId, useDesign } from '../store';
import { inKit, withKit, withKey, type TrayData } from '../tray/tray';
import { Checkbox, NumberInput, Row } from './controls';
import { Section } from './Section';
import { HELP } from './help';

const NO_KIT: KitColor[] = [];

export function KitSection({ type }: Readonly<{ type: ComponentType }>) {
  const colors = useStore((s) => s.view?.playerColors ?? NO_KIT);
  return (
    <Section title="Player kit" help={HELP.playerKit}>
      <p className="muted">
        {colors.length
          ? `Made in ${colors.map((c) => c.name).join(', ')}.`
          : 'The project has no player colours yet.'}{' '}
        <Button variant="quiet" onClick={() => showDesignPage('assets')}>
          Player colours…
        </Button>
      </p>
      <KitMembership id={type.id} players={colors.length} perPlayer={usesPlayer(type)} />
    </Section>
  );
}

/** Whether the component is in the kit, and how many of it each player gets. */
function KitMembership({
  id,
  players,
  perPlayer,
}: Readonly<{ id: string; players: number; perPlayer: boolean }>) {
  const [tray, setTray] = useState<TrayData>();
  // Edits made here; a read that started before the latest one is out of date.
  const edits = useRef(0);
  // A new component has no inventory until it is saved; read it once it is.
  const saved = useStore((s) => Boolean(s.view?.types[id]));
  useEffect(() => {
    let current = true;
    setTray(undefined);
    if (!saved) return;
    const started = edits.current;
    fetchTray(projectId(), id).then(
      (read) => current && started === edits.current && setTray(read),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [id, saved]);
  const save = (next: TrayData) => {
    // Shown at once; the server saves edits in the order they are sent.
    edits.current++;
    setTray(next);
    void run(() => saveTray(projectId(), id, next));
  };
  const kit = tray ? inKit(tray.entries) : false;
  const first = tray?.entries.find((entry) => entry.kit);
  return (
    <>
      <Checkbox
        label="Part of the player kit"
        checked={kit}
        disabled={!tray || (players === 0 && !kit)}
        onChange={(on) => tray && save({ ...tray, entries: withKit(tray.entries, on) })}
      />
      {perPlayer && tray && !kit && (
        <p className="muted">
          Its colours are per player, but it is in no player kit, so it is drawn grey.
        </p>
      )}
      {kit && tray && (
        <Row label="Copies per player">
          {(rowId) => (
            <NumberInput
              id={rowId}
              value={first?.count}
              placeholder="1"
              onChange={(count) =>
                save({
                  ...tray,
                  entries: tray.entries.map((e) => (e.kit ? withKey(e, 'count', count) : e)),
                })
              }
            />
          )}
        </Row>
      )}
    </>
  );
}

/** Runs a change the server makes, showing what went wrong when it is refused. */
async function run(change: () => Promise<unknown>): Promise<void> {
  try {
    await change();
  } catch (err) {
    useDesign.setState({ message: (err as Error).message });
  }
}
