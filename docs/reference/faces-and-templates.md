# Faces and templates

A component's look is its `face`: the outline, and how the front is drawn. A component that is `flippable` may also describe its back, as `flippable: { back: ... }`. All the keys are listed in the [library reference](library.md#face).

## The face

| Key      | What it does                                                                                          |
| -------- | ----------------------------------------------------------------------------------------------------- |
| `shape`  | The outline: `rect` (the default), `circle`, `hex`, `triangle`, `meeple` or `cube`. A `circle` fills the component, so it is an oval when the component is not square. `ellipse` and `disc` are older names for `circle` and still work. |
| `corner` | Rounded corners, as a radius in millimetres                                                           |
| `fill`   | The colour inside the outline, drawn first                                                            |
| `stroke` | The outline's colour                                                                                  |
| `image`  | An image from the assets file covering the face, or one tile of it                                    |
| `layers` | Text, shapes and images, drawn over the image                                                         |
| `labels` | The older form of text, drawn last, on top of everything else                                         |

The back takes the same keys apart from `shape` and `corner`: both sides share one outline. A flippable component that describes no back gets a plain dark one.

## Layers

Layers draw everything over the face's image: its text, a band of colour, a circle behind a number, a picture placed somewhere on the face. There are three kinds, chosen by their first key:

| Layer   | Draws                                                    | Main keys                                            |
| ------- | -------------------------------------------------------- | ---------------------------------------------------- |
| `text`  | Text, optionally wrapped to `width`                      | `at`, `font`, `color`, `align`, `valign`             |
| `image` | An image asset by name, or a file in the project folder  | `at`, `size`, `fit`                                  |
| `shape` | `rect`, `circle`, `hex`, `triangle`, and more | `at`, `size` or `r`, `corner`, `fill`, `stroke`, `strokeWidth` |

A shape fills the box `size` gives it, from `at` as its top-left corner. A circle fills its box, so a box that is not square gives an oval. Circles, hexes and triangles can take a radius `r` instead, and are then drawn around `at`. Rectangles and cubes round their corners by `corner` millimetres.

Every layer and label also takes `rotate`, `opacity` and `when`. Positions are in millimetres from the face's top-left corner; see [Units and coordinates](units-and-coordinates.md).

A face is drawn in this order: `fill`, then `image`, then `layers` in list order, then `labels` in list order. Later items sit on top of earlier ones.

A text layer shows its `text`, with `{{field}}` placeholders filled in from each component, so `text: '{{name}}'` shows each card's name:

```yaml
layers:
  - { shape: rect, at: [0, 0], size: [63, 16], fill: forest }
  - { text: '{{name}}', at: [5, 8], valign: middle, font: { size: 15, weight: bold }, color: parchment }
  - { text: '{{text}}', at: [6.5, 64], width: 50, align: center, font: { size: 12, style: italic } }
```

`at` places the text, `width` wraps it, `align` and `valign` say which corner or edge `at` is, and `font` and `color` style it.

## Labels

Files from earlier versions of Trayful may keep their text under `labels` instead: the same keys as a text layer, with `field: name` as a short way to write `text: '{{name}}'`, always drawn after the layers. A label's `field` need not be declared under `fields`: it then becomes an optional text field. Labels still work, but new text belongs in `layers`; the designer's **Make labels text layers** rewrites a component's labels as text layers that look the same.

## Templates

Text layers' and labels' text, image layers' images and colours may contain `{{field}}` placeholders. A face's own `image` names an asset and takes no placeholders; use `tile: instance` to vary it per component. Each component fills them in from its own data, which comes from the inventory:

```yaml
fields:
  name: string
  suit: { enum: [red, green] }
face:
  fill: '{{suit}}'
  layers:
    - { text: 'The {{name}}', at: [5, 5] }
```

- Every placeholder must name a field of the component; the validator reports any that do not.
- `{{player}}` is the colour of the [player kit](players-and-hands.md#player-kits) the component is in, such as `fill: '{{player}}'`; it needs no field.
- A field without a value (an optional field left out) becomes empty text.
- Quote values that start with `{{` in YAML, as in `'{{suit}}'`, or YAML reads them as a map.

## Showing a layer only sometimes

`when` takes a template. The layer or label is drawn only when it comes out as something other than empty, `false` or `0`:

<!-- example: examples/harvest-moon/library/cards.yaml -->

```yaml
- { image: '{{art}}', at: [5, 15], when: '{{art}}', size: [53, 40] }
```

Use a `bool` field for on/off details (`when: '{{starter}}'`), or an optional field to draw a layer only for components that have it.

## Colours

A colour is any CSS colour (`'#c5523a'`, `white`, `rgb(20 40 60)`), a name from the assets file's `colors`, or a template that becomes one. The colours are shared by the whole project:

<!-- example: examples/harvest-moon/assets.yaml -->

```yaml
colors:
  red: '#c5523a'
  green: '#5b7f5f'
  gold: '#e0a933'
  ink: '#3b2f2a'
  forest: '#134034'
  walnut: '#8b5e3c'
  parchment: '#f6eedb'
```

Named colours win over CSS names, so `red` above means this red, not the browser's.

## Images

A face's `image` names an image in the [assets file](assets.md). It may be the name alone, for the whole image, or `{ asset, tile }` for one tile of an image cut into `rows` and `cols`:

| Written                                   | Shows                                                                |
| ----------------------------------------- | -------------------------------------------------------------------- |
| `image: board`                            | The whole image, or for a die or counter, the tile of its value      |
| `image: { asset: icons, tile: 4 }`        | Tile 4, counting from 0, left to right, then top to bottom           |
| `image: { asset: icons, row: 1, col: 1 }` | The same tile, by row and column                                     |
| `image: { asset: icons, tile: instance }` | The tile each component names with a `tile` value in the inventory   |
| `image: { asset: dice, tile: value }`     | The tile of a die's or counter's value: the first value shows tile 0 |

`fit` (`cover`, `contain` or `stretch`) says how the image fills the face.

An image layer's `image` is an asset name or a path relative to the project folder, using `/` on every system, and may be a template such as `'{{art}}'` (with an `image` field). Images in the assets file and names written directly in a component are checked when the project loads; names that come from data are not, and show as an empty box when wrong. See [Use your own images](../howto/your-own-images.md).
