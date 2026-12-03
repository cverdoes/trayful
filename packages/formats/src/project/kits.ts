// Player kits: the manifest's player colours, and the copies of a design made for each.
import { PLAYER_FIELD, usesPlayer } from '../components/component.js';
import type { Problem } from '../diagnostics.js';
import type { InventoryEntry, ManifestFile, PlayerColor, Scalar } from '../schemas/index.js';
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

/** A design to make copies of: the start of their ids, and their data. */
export interface Design {
  baseId: string;
  data: Record<string, Scalar>;
}

/** One design per player colour, each with the colour as `player` and in its id. */
export function kitDesigns(design: Design, colors: KitColor[]): Design[] {
  return colors.map(({ color }) => ({
    baseId: `${design.baseId}.${color}`,
    data: { ...design.data, [PLAYER_FIELD]: color },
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
