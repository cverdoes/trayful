// Images that components show straight from a file, without a name in the assets
// file: a layer's path, or a path that a field such as `{{art}}` fills in. Pure, so
// what the assets page lists can be tested.
import { drawingOf, type Assets, type ComponentType, type Scalar } from '@trayful/formats/browser';

export interface FileImage {
  /** Path inside the project folder. */
  file: string;
  /** Names of the component types that show it, in the order they come. */
  shownBy: string[];
}

/**
 * The image files the components draw that no name in the assets file stands
 * for, in the order they are first met. Each type is drawn with each of its
 * components' data, front and back, exactly as the table draws them; a type with
 * no components yet is drawn with no data, which still finds the paths its
 * layers name directly.
 */
export function fileImages(
  types: Record<string, ComponentType>,
  components: readonly { type: string; data: Record<string, Scalar> }[],
  assets: Assets,
): FileImage[] {
  const named = new Set(Object.values(assets.images).map((image) => image.file));
  const found = new Map<string, Set<string>>();
  for (const type of Object.values(types)) {
    for (const file of drawnFiles(type, components, assets)) {
      if (named.has(file)) continue;
      const users = found.get(file) ?? new Set<string>();
      users.add(type.name ?? type.id);
      found.set(file, users);
    }
  }
  return [...found].map(([file, users]) => ({ file, shownBy: [...users] }));
}

/** Every image file a type draws, on either side, for each of its components. */
function drawnFiles(
  type: ComponentType,
  components: readonly { type: string; data: Record<string, Scalar> }[],
  assets: Assets,
): string[] {
  const data = components.filter((c) => c.type === type.id).map((c) => c.data);
  return (data.length ? data : [{}]).flatMap((shown) =>
    (['up', 'down'] as const).flatMap((face) =>
      drawingOf(type, { face, data: shown }, assets).layers.flatMap((layer) =>
        layer.kind === 'image' ? [layer.file] : [],
      ),
    ),
  );
}
