import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { drawnShape, SHAPES, type ComponentType } from '@trayful/formats/browser';
import {
  addItem,
  canMove,
  itemLabel,
  itemsOf,
  moveItem,
  newLayer,
  removeItem,
  sideOf,
  sidePath,
  withLabelsAsLayers,
  type Item,
  type LayerKind,
  type Side,
} from '../edit';
import { ColorInput, NumberInput, Row, Select } from './controls';
import { ImagePicker } from '../assets/ImagePicker';
import { LayerSection } from './LayerSection';
import { PageLink } from './PageLink';
import { itemsSummary } from '../pages';
import { itemsVary } from '../varies';
import { Section } from './Section';
import { editDraft, setValue, useDesign } from '../store';

/**
 * One side of a component, the way it is built up: its colours and outline, an
 * image, then what is drawn over them: text, shapes and pictures, edited on a
 * page of their own, which the side links to.
 */
export function SideSection({ type, side }: Readonly<{ type: ComponentType; side: Side }>) {
  const at = (key: string) => [...sidePath(side), key];
  const name = side === 'front' ? 'Face' : 'Back';
  const drawing = itemsSummary(type, side);
  return (
    <Section title={name}>
      {side === 'front' && <OutlineRows type={type} />}
      <Row label="Fill" path={at('fill')}>
        {(id) => (
          <ColorInput
            fields
            id={id}
            value={sideOf(type, side)?.fill}
            onChange={setValue(at('fill'))}
          />
        )}
      </Row>
      <Row label="Outline colour" path={at('stroke')}>
        {(id) => (
          <ColorInput
            fields
            id={id}
            value={sideOf(type, side)?.stroke}
            onChange={setValue(at('stroke'))}
          />
        )}
      </Row>
      <ImagePicker type={type} side={side} />
      <PageLink
        title="Drawing"
        count={drawing.length}
        summary={drawing.join(', ') || 'Text, shapes and pictures'}
        page={{ kind: 'drawing', side }}
        varies={itemsVary(type, side)}
      />
    </Section>
  );
}

/**
 * The page for what is drawn on a side: the text, shapes and pictures in drawing
 * order, a button to add one, then the selected one's settings. Labels, from
 * before text layers did all they do, are listed last, as they are drawn on top,
 * with a button to make them text layers.
 */
export function DrawingPage({ type, side }: Readonly<{ type: ComponentType; side: Side }>) {
  const selected = useDesign((s) => (s.side === side ? s.layer : undefined));
  const chosen = selected === undefined ? undefined : itemsOf(type, side)[selected];
  const labels = itemsOf(type, side).some((item) => item.label);
  return (
    <>
      <p className="muted">
        Everything drawn over this side’s colour and image: text, shapes and pictures. Add a layer,
        then select it here or on the preview to edit it. Later layers sit on top; the arrows
        reorder them.
      </p>
      <ItemList type={type} side={side} selected={selected} />
      {labels && (
        <div className="design-labels-note">
          <p className="muted">
            Labels are text from earlier Trayful files, always drawn on top. Text layers do all they
            do.
          </p>
          <Button
            onClick={() => {
              editDraft(withLabelsAsLayers);
              useDesign.setState({ layer: undefined });
            }}
          >
            Make labels text layers
          </Button>
        </div>
      )}
      {chosen && <LayerSection item={chosen} />}
    </>
  );
}

/** The outline every side shares: its shape, and for rectangles how round the corners are. */
function OutlineRows({ type }: Readonly<{ type: ComponentType }>) {
  const shape = type.face?.shape ?? 'rect';
  return (
    <>
      <Row label="Shape" path={['face', 'shape']}>
        {(id) => (
          <Select
            id={id}
            value={type.face?.shape && drawnShape(type.face.shape)}
            options={SHAPES.filter((s) => s !== 'rect')}
            onChange={setValue(['face', 'shape'])}
            empty="rect"
          />
        )}
      </Row>
      {shape === 'rect' && (
        <Row label="Corner (mm)" path={['face', 'corner']}>
          {(id) => (
            <NumberInput
              id={id}
              value={type.face?.corner}
              onChange={setValue(['face', 'corner'])}
              placeholder="0"
            />
          )}
        </Row>
      )}
    </>
  );
}

const ADDABLE_LAYERS: [LayerKind, string][] = [
  ['text', 'Text'],
  ['shape', 'Shape'],
  ['image', 'Picture'],
];

/**
 * A side's layers, then any labels, in drawing order (on top last), with buttons
 * to select, reorder, remove and add them.
 */
function ItemList({
  type,
  side,
  selected,
}: Readonly<{ type: ComponentType; side: Side; selected?: number }>) {
  const listed = itemsOf(type, side).map((item, index) => ({ item, index }));
  const select = (layer: number | undefined) =>
    useDesign.setState({ side, layer, target: undefined });
  const add = (item: Parameters<typeof addItem>[2]) => {
    let index: number | undefined;
    editDraft((t) => {
      const added = addItem(t, side, item);
      index = added.index;
      return added.type;
    });
    select(index);
  };
  const change = (edit: (t: ComponentType) => ComponentType, layer: number | undefined) => {
    editDraft(edit);
    select(layer);
  };
  return (
    <div className="design-layers">
      <ol aria-label="Layers">
        {listed.map(({ item, index }) => (
          // Layers have no ids; their place in the list is what the file has too.
          <li key={index} className={index === selected ? 'chosen' : undefined}>
            <ItemButtons
              item={item}
              onSelect={() => select(index)}
              onMove={(by) => change((t) => moveItem(t, side, index, by), index + by)}
              canMove={(by) => canMove(type, side, index, by)}
              onRemove={() => change((t) => removeItem(t, side, index), undefined)}
            />
          </li>
        ))}
      </ol>
      <Menu
        label="Add layer"
        align="start"
        button={{ kind: 'secondary', icon: 'plus', text: 'Add layer' }}
        items={ADDABLE_LAYERS.map(([kind, label]) => ({
          label,
          onSelect: () => add({ layer: newLayer(kind, type) }),
        }))}
      />
    </div>
  );
}

function ItemButtons({
  item,
  onSelect,
  onMove,
  canMove: movable,
  onRemove,
}: Readonly<{
  item: Item;
  onSelect: () => void;
  onMove: (by: 1 | -1) => void;
  canMove: (by: 1 | -1) => boolean;
  onRemove: () => void;
}>) {
  return (
    <>
      <button type="button" className="layer-name" onClick={onSelect}>
        {itemLabel(item)}
      </button>
      <button
        type="button"
        title="Draw earlier (further down)"
        aria-label="Move down"
        onClick={() => onMove(-1)}
        disabled={!movable(-1)}
      >
        <Icon name="arrowDown" />
      </button>
      <button
        type="button"
        title="Draw later (on top)"
        aria-label="Move up"
        onClick={() => onMove(1)}
        disabled={!movable(1)}
      >
        <Icon name="arrowUp" />
      </button>
      <button type="button" aria-label="Remove" title="Remove" onClick={onRemove}>
        <Icon name="x" />
      </button>
    </>
  );
}
