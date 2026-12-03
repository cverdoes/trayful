// Player kits: the manifest's player colours, and the copies of a design made for each.
import { PLAYER_FIELD, usesPlayer } from '../components/component.js';
import type { Problem } from '../diagnostics.js';
import type {
  InventoryEntry,
  ManifestFile,
  PlayerColor,
  Scalar,
  SetupFile,
} from '../schemas/index.js';
import type { ResolvedType } from './resolved.js';

/** One player's colour in the kit, with the name shown for it. */
export interface KitColor {
  color: string;
  name: string;
}

/** The manifest's player colours, in seat order; none when it reserves none. */
export function kitColors(manifest: Pick<ManifestFile, 'playerColors'>): KitColor[] {
  return (manifest.playerColors ?? []).map(kitColor);
}

function kitColor(written: PlayerColor): KitColor {
  return typeof written === 'string'
    ? { color: written, name: written }
    : { color: written.color, name: written.name ?? written.color };
}

/**
 * Player colours given twice, and names that are no colour: not in the assets file's
 * colours, and not plain letters as CSS colour names such as `blue` are.
 */
export function kitColorProblems(
  colors: KitColor[],
  assetColors: Record<string, string>,
): Problem[] {
  const seen = new Set<string>();
  const problems: Problem[] = [];
  for (const [i, { color }] of colors.entries()) {
    const path = ['playerColors', i];
    if (seen.has(color)) problems.push({ path, message: `"${color}" is a player colour twice.` });
    seen.add(color);
    if (assetColors[color] === undefined && !/^[a-z]+$/.test(color))
      problems.push({
        path,
        message: `"${color}" is not one of the assets file's colours. Add it under "colors" there.`,
      });
  }
  return problems;
}

/**
 * The player colour a setup's `kit` names: one of the colours, or its number among
 * them from 1, as `{n}` gives it in a step for each seat.
 */
export function kitColorOf(name: string, colors: readonly KitColor[]): string | undefined {
  if (/^\d+$/.test(name)) return colors[Number(name) - 1]?.color;
  return colors.find((c) => c.color === name)?.color;
}

/**
 * A setup for players with a seat for each player colour, in their order, when it
 * lists no seats of its own. A setup is for players when it has `players` or a step
 * `for` the seats; any other setup stays as it is, without seats.
 */
export function withKitSeats<S extends SetupFile>(setup: S, colors: readonly KitColor[]): S {
  const forPlayers = setup.players !== undefined || setup.steps.some((s) => s.for);
  if (setup.seats || colors.length === 0 || !forPlayers) return setup;
  return {
    ...setup,
    seats: colors.map(({ color, name }) => ({
      id: color,
      ...(name === color ? {} : { name }),
      color,
    })),
  };
}

/**
 * A setup's problems, saying where its seats came from when there are too few of
 * them for its players and the setup did not list them itself.
 */
export function kitSeatProblems(problems: Problem[], listed: SetupFile): Problem[] {
  if (listed.seats) return problems;
  return problems.map((p) =>
    p.path.join('.') === 'players' && p.message.includes(' seats; there are ')
      ? {
          ...p,
          message: `${p.message} Without "seats", there is one for each of the "playerColors" in trayful.yaml.`,
        }
      : p,
  );
}

/** A design to make copies of: the start of their ids, their data, and its kit's colour. */
export interface Design {
  baseId: string;
  data: Record<string, Scalar>;
  kit?: string;
}

/** One design per player colour, each with the colour as `player` and in its id. */
export function kitDesigns(design: Design, colors: KitColor[]): Design[] {
  return colors.map(({ color }) => ({
    baseId: `${design.baseId}.${color}`,
    data: { ...design.data, [PLAYER_FIELD]: color },
    kit: color,
  }));
}

/**
 * What is wrong with an entry's place in the player kit: a kit with no colours to
 * make, or that cannot tell its copies apart, or faces waiting for a kit's colour
 * that this entry, outside the kit, will never give them.
 */
export function kitProblem(
  entry: InventoryEntry,
  type: ResolvedType,
  colors: KitColor[],
): { message: string; severity: 'error' | 'warning' } | undefined {
  const error = (message: string) => ({ message, severity: 'error' as const });
  if (!entry.kit) {
    return usesPlayer(type) && !type.fields?.[PLAYER_FIELD]
      ? {
          message: `"${type.id}" is drawn in its player's colour ({{player}}), but this entry is not part of the player kit, so its components have none. Add "kit: true".`,
          severity: 'warning',
        }
      : undefined;
  }
  if (colors.length === 0)
    return error(
      'There are no player colours to make kits in. List them as "playerColors" in trayful.yaml.',
    );
  if (entry.each) return error('A player kit entry cannot use "each".');
  if (type.fields?.[PLAYER_FIELD])
    return error(
      `"${type.id}" has a field "player" of its own; a player kit gives it the player's colour. Rename the field.`,
    );
  return undefined;
}
