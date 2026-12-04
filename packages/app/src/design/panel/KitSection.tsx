// The player kit in the inspector: the colours the project's player kits are made
// in, and whether the component being designed is part of the kit, with how many
// of it each player gets. The colours are the project's; the rest is the
// component's inventory, which the Tray shows too.
import type { KitColor, PlayerColor } from '@trayful/formats/browser';
import { useEffect, useState } from 'react';
import { useStore } from '../../store';
import { IconButton } from '../../ui/Button';
import { fetchTray, savePlayerColors, saveTray } from '../api';
import { projectId, useDesign } from '../store';
import { inKit, withKit, withKey, type TrayData } from '../tray/tray';
import { Checkbox, NumberInput, Row, Select } from './controls';
import { Section } from './Section';
import { HELP } from './help';

const NO_KIT: KitColor[] = [];
const NO_COLOURS: Record<string, string> = {};

export function KitSection({ id }: Readonly<{ id: string }>) {
  const colors = useStore((s) => s.view?.playerColors ?? NO_KIT);
  return (
    <Section title="Player kit" help={HELP.playerKit}>
      <KitColors colors={colors} />
      <KitMembership id={id} players={colors.length} />
    </Section>
  );
}

/** The player colours, in seat order: each can be taken out, and the project's others added. */
function KitColors({ colors }: Readonly<{ colors: KitColor[] }>) {
  const named = useStore((s) => s.view?.assets.colors ?? NO_COLOURS);
  const unused = Object.keys(named).filter((name) => !colors.some((c) => c.color === name));
  const save = (next: KitColor[]) => void run(() => savePlayerColors(projectId(), written(next)));
  return (
    <Row label="Player colours">
      {(id) => (
        <>
          <ul className="design-kit-colours">
            {colors.map((kit) => (
              <li key={kit.color}>
                <span
                  className="ui-swatch"
                  style={{ background: named[kit.color] ?? kit.color }}
                  aria-hidden
                />
                {kit.name}
                <IconButton
                  icon="x"
                  label={`Take out ${kit.name}`}
                  onClick={() => save(colors.filter((c) => c !== kit))}
                />
              </li>
            ))}
          </ul>
          <Select
            id={id}
            value={undefined}
            options={unused}
            empty={unused.length ? 'Add a colour…' : 'Name colours on the Assets page'}
            onChange={(color) => color && save([...colors, { color, name: color }])}
          />
        </>
      )}
    </Row>
  );
}

/** Colours as the manifest writes them: the name alone, unless it is shown under another. */
function written(colors: KitColor[]): PlayerColor[] {
  return colors.map(({ color, name }) => (name === color ? color : { color, name }));
}

/** Whether the component is in the kit, and how many of it each player gets. */
function KitMembership({ id, players }: Readonly<{ id: string; players: number }>) {
  const [tray, setTray] = useState<TrayData>();
  // A new component has no inventory until it is saved; read it once it is.
  const saved = useStore((s) => Boolean(s.view?.types[id]));
  useEffect(() => {
    let current = true;
    setTray(undefined);
    if (!saved) return;
    fetchTray(projectId(), id).then(
      (read) => current && setTray(read),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [id, saved]);
  const save = (next: TrayData) => {
    // Shown at once; the server saves edits in the order they are sent.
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
