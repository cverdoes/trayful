// The project's player colours: the named colours its player kits are made in, in
// seat order. The Assets page marks which of its colours they are; the manifest
// keeps them as `playerColors`.
import type { KitColor, PlayerColor } from '@trayful/formats/browser';
import { useStore } from '../../store';
import { IconButton } from '../../ui/Button';
import { savePlayerColors } from '../api';
import { projectId } from '../store';

/** Runs a change to the project's files; a refusal comes back as the message to show. */
export type Run = (change: () => Promise<unknown>) => void;

const NO_KIT: KitColor[] = [];
const NO_COLOURS: Record<string, string> = {};

/** The player colours, and a way to mark a colour as one, or take it out, saved as it changes. */
export function usePlayerColors(run: Run) {
  const colors = useStore((s) => s.view?.playerColors ?? NO_KIT);
  const save = (next: KitColor[]) => run(() => savePlayerColors(projectId(), written(next)));
  return {
    colors,
    isPlayer: (color: string) => colors.some((c) => c.color === color),
    /** Marks a colour as the next player's, or takes it out; the others keep their seats. */
    mark: (color: string, on: boolean) =>
      save(on ? [...colors, { color, name: color }] : colors.filter((c) => c.color !== color)),
  };
}

/** Colours as the manifest writes them: the name alone, unless it is shown under another. */
function written(colors: readonly KitColor[]): PlayerColor[] {
  return colors.map(({ color, name }) => (name === color ? color : { color, name }));
}

/** The player colours in seat order, each with a swatch and a button to take it out. */
export function PlayerColorList({ run }: Readonly<{ run: Run }>) {
  const named = useStore((s) => s.view?.assets.colors ?? NO_COLOURS);
  const { colors, mark } = usePlayerColors(run);
  if (colors.length === 0)
    return <p className="muted">None yet. Mark a colour as a player colour to make player kits.</p>;
  return (
    <ol className="design-kit-colours">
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
            onClick={() => mark(kit.color, false)}
          />
        </li>
      ))}
    </ol>
  );
}
