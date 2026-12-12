import {
  drawnShape,
  SHAPES,
  shapeRadius,
  takesCorner,
  takesRadius,
  type Layer,
} from '@trayful/formats/browser';
import { reshapedLayer, withRadius } from '../canvas/manipulate';
import { editType, layerKind, type Item, type Path } from '../edit';
import { ColorInput, NumberInput, PairInput, Row, Select, SizeInput, TextInput } from './controls';
import { editDraft, setValue, useDesign } from '../store';

type TextLayer = Extract<Layer, { text: string }>;
type ImageLayer = Extract<Layer, { image: string }>;
type ShapeLayer = Extract<Layer, { shape: string }>;

/** The selected layer's or label's settings: where it sits, then what it draws. */
export function LayerSection({ item }: Readonly<{ item: Item }>) {
  const { layer, path, label } = item;
  const at = (...key: Path) => [...path, ...key];
  return (
    <div className="design-layer" aria-label="Selected layer">
      <h4>{label ? 'Selected label' : 'Selected layer'}</h4>
      {label && <LabelRows field={label.field} text={label.text} at={at} />}
      {'text' in layer && <TextRows layer={layer} at={at} label={Boolean(label)} />}
      {'image' in layer && <ImageRows layer={layer} at={at} />}
      {layerKind(layer) === 'shape' && <ShapeRows layer={layer as ShapeLayer} at={at} />}
      <Row label="Position (mm)" path={at('at')}>
        {(id) => <PairInput id={id} value={layer.at} onChange={setValue(at('at'))} />}
      </Row>
      <Row label="Rotate (°), opacity" path={at('rotate')}>
        {(id) => (
          <div className="design-pair">
            <NumberInput
              id={id}
              value={layer.rotate}
              onChange={setValue(at('rotate'))}
              placeholder="0"
            />
            <NumberInput
              label="Opacity"
              value={layer.opacity}
              onChange={setValue(at('opacity'))}
              placeholder="1"
            />
          </div>
        )}
      </Row>
      <Row label="Show when" path={at('when')}>
        {(id) => (
          <TextInput
            id={id}
            value={layer.when}
            onChange={setValue(at('when'))}
            placeholder="always"
            list="design-fields"
          />
        )}
      </Row>
    </div>
  );
}

type At = (...key: Path) => Path;

/** A drop-down of the component's fields, to put one in the text where it ends. */
function FieldInserter({ onPick }: Readonly<{ onPick: (field: string) => void }>) {
  const declared = useDesign((s) => s.draft?.fields);
  const fields = Object.keys(declared ?? {});
  if (fields.length === 0) return null;
  return (
    <Select
      label="Insert a field"
      value={undefined}
      options={fields}
      empty="Insert a field…"
      onChange={(name) => name && onPick(name)}
    />
  );
}

/**
 * What a label shows: a field, filled per component, or its own fixed text.
 * Giving a field drops the text, and clearing it brings text back.
 */
function LabelRows({ field, text, at }: Readonly<{ field?: string; text?: string; at: At }>) {
  const setField = (name: string | undefined) =>
    editDraft((t) => {
      // Add the new key before dropping the old one, so the label is never left
      // empty, which would tidy it out of the list.
      if (name) return editType(editType(t, at('field'), name), at('text'), undefined);
      return editType(editType(t, at('text'), text ?? 'Label'), at('field'), undefined);
    }, true);
  return (
    <>
      <Row label="Field" path={at('field')}>
        {(id) => <TextInput id={id} value={field} onChange={setField} placeholder="fixed text" />}
      </Row>
      {field === undefined && (
        <Row label="Text" path={at('text')} vary="string">
          {(id) => <TextInput id={id} value={text} onChange={setValue(at('text'))} />}
        </Row>
      )}
    </>
  );
}

function TextRows({ layer, at, label }: Readonly<{ layer: TextLayer; at: At; label: boolean }>) {
  return (
    <>
      {!label && (
        <Row label="Text" path={at('text')} vary="string">
          {(id) => (
            <>
              <textarea
                id={id}
                rows={2}
                value={layer.text}
                onChange={(e) => setValue(at('text'))(e.target.value)}
              />
              <FieldInserter onPick={(name) => setValue(at('text'))(`${layer.text}{{${name}}}`)} />
            </>
          )}
        </Row>
      )}
      <Row label="Wrap width (mm)" path={at('width')}>
        {(id) => (
          <NumberInput
            id={id}
            value={layer.width}
            onChange={setValue(at('width'))}
            placeholder="none"
          />
        )}
      </Row>
      <Row label="Align" path={at('align')}>
        {(id) => (
          <div className="design-pair">
            <Select
              id={id}
              value={layer.align}
              options={['left', 'center', 'right'] as const}
              onChange={setValue(at('align'))}
              empty="left"
            />
            <Select
              label="Vertical align"
              value={layer.valign}
              options={['top', 'middle', 'bottom'] as const}
              onChange={setValue(at('valign'))}
              empty="top"
            />
          </div>
        )}
      </Row>
      <FontRows layer={layer} at={at} />
      <Row label="Colour" path={at('color')} vary="color">
        {(id) => <ColorInput fields id={id} value={layer.color} onChange={setValue(at('color'))} />}
      </Row>
    </>
  );
}

/** Its size, weight and style, on one row. */
function FontRows({ layer, at }: Readonly<{ layer: TextLayer; at: At }>) {
  return (
    <Row label="Font (pt)" path={at('font', 'size')}>
      {(id) => (
        <div className="design-pair">
          <NumberInput
            id={id}
            value={layer.font?.size}
            onChange={setValue(at('font', 'size'))}
            placeholder="10"
          />
          <Select
            label="Weight"
            value={layer.font?.weight}
            options={['normal', 'bold'] as const}
            onChange={setValue(at('font', 'weight'))}
            empty="normal"
          />
          <Select
            label="Style"
            value={layer.font?.style}
            options={['normal', 'italic'] as const}
            onChange={setValue(at('font', 'style'))}
            empty="normal"
          />
        </div>
      )}
    </Row>
  );
}

function ImageRows({ layer, at }: Readonly<{ layer: ImageLayer; at: At }>) {
  return (
    <>
      <Row label="Image" path={at('image')} vary="image">
        {(id) => (
          <TextInput
            id={id}
            value={layer.image}
            onChange={(v) => setValue(at('image'))(v ?? '')}
            placeholder="assets/art.svg or {{field}}"
            list="design-fields"
          />
        )}
      </Row>
      <Row label="Size (mm)" path={at('size')}>
        {(id) => <SizeInput id={id} value={layer.size} onChange={setValue(at('size'))} />}
      </Row>
      <Row label="Fit" path={at('fit')}>
        {(id) => (
          <Select
            id={id}
            value={layer.fit}
            options={['cover', 'contain', 'stretch'] as const}
            onChange={setValue(at('fit'))}
            empty="cover"
          />
        )}
      </Row>
    </>
  );
}

function ShapeRows({ layer, at }: Readonly<{ layer: ShapeLayer; at: At }>) {
  // Both keep the shape where it is on the face; see `reshapedLayer` and `withRadius`.
  const reshape = (shape: ShapeLayer['shape'] | undefined) =>
    editDraft((t) => editType(t, at(), reshapedLayer(layer, shape ?? 'rect')));
  const setRadius = (r: number | undefined) =>
    editDraft((t) => editType(t, at(), withRadius(layer, r)), true);
  return (
    <>
      <Row label="Shape" path={at('shape')}>
        {(id) => (
          <Select id={id} value={drawnShape(layer.shape)} options={SHAPES} onChange={reshape} />
        )}
      </Row>
      {/* A radius, while set, decides the size. */}
      {shapeRadius(layer) === undefined && (
        <Row label="Size (mm)" path={at('size')}>
          {(id) => <SizeInput id={id} value={layer.size} onChange={setValue(at('size'))} />}
        </Row>
      )}
      {takesRadius(layer.shape) && (
        <Row label="Radius (mm)" path={at('r')}>
          {(id) => (
            <NumberInput id={id} value={layer.r} onChange={setRadius} placeholder="use size" />
          )}
        </Row>
      )}
      {takesCorner(layer.shape) && (
        <Row label="Corner (mm)" path={at('corner')}>
          {(id) => (
            <NumberInput
              id={id}
              value={layer.corner}
              onChange={setValue(at('corner'))}
              placeholder={layer.shape === 'cube' ? '1' : '0'}
            />
          )}
        </Row>
      )}
      <Row label="Fill" path={at('fill')} vary="color">
        {(id) => <ColorInput fields id={id} value={layer.fill} onChange={setValue(at('fill'))} />}
      </Row>
      <Row label="Outline" path={at('stroke')} vary="color">
        {(id) => (
          <ColorInput fields id={id} value={layer.stroke} onChange={setValue(at('stroke'))} />
        )}
      </Row>
      <Row label="Outline width (mm)" path={at('strokeWidth')}>
        {(id) => (
          <NumberInput id={id} value={layer.strokeWidth} onChange={setValue(at('strokeWidth'))} />
        )}
      </Row>
    </>
  );
}
