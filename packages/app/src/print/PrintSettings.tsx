// The choices along the top of the print page: paper, orientation, margin, copies and sides.
import { NumberInput, Select } from '../design/panel/controls';
import { Field } from '../ui/Field';
import {
  CUSTOM_PAPER,
  MAX_MARGIN,
  type Copies,
  type FlipEdge,
  type Orientation,
  type PrintOptions,
  type Sides,
} from './options';
import { PAPERS, type PaperName } from './paper';

const PAPER_LABELS: Record<PaperName, string> = {
  a4: PAPERS.a4.label,
  letter: PAPERS.letter.label,
  a3: PAPERS.a3.label,
  tabloid: PAPERS.tabloid.label,
  custom: 'Custom size',
};

const ORIENTATION_LABELS: Record<Orientation, string> = {
  auto: 'Whichever fits more',
  portrait: 'Portrait',
  landscape: 'Landscape',
};
const COPIES_LABELS: Record<Copies, string> = {
  every: 'Every copy',
  designs: 'One of each design',
};
const SIDES_LABELS: Record<Sides, string> = {
  both: 'Fronts and backs',
  fronts: 'Fronts only',
  backs: 'Backs only',
};
const FLIP_LABELS: Record<FlipEdge, string> = { long: 'Long edge', short: 'Short edge' };

const keys = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[];

/** A drop-down of fixed choices that always has a value. */
function Choice<T extends string>({
  label,
  value,
  labels,
  onChange,
}: Readonly<{ label: string; value: T; labels: Record<T, string>; onChange: (value: T) => void }>) {
  return (
    <Field label={label}>
      <Select
        value={value}
        options={keys(labels)}
        labels={labels}
        onChange={(next) => next && onChange(next)}
      />
    </Field>
  );
}

/** A size in millimetres, kept when it is within `min` and `max`. */
function Millimetres({
  label,
  value,
  min,
  max,
  onChange,
}: Readonly<{
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}>) {
  return (
    <Field label={`${label} (mm)`}>
      <NumberInput
        value={value}
        onChange={(next) => next !== undefined && next >= min && next <= max && onChange(next)}
      />
    </Field>
  );
}

export function PrintSettings({
  options,
  onChange,
}: Readonly<{ options: PrintOptions; onChange: (options: PrintOptions) => void }>) {
  const set = (change: Partial<PrintOptions>) => onChange({ ...options, ...change });
  const [width, height] = options.custom;
  return (
    <div className="print-settings">
      <Choice
        label="Paper"
        value={options.paper}
        labels={PAPER_LABELS}
        onChange={(paper) => set({ paper })}
      />
      {options.paper === 'custom' && (
        <>
          <Millimetres
            label="Width"
            value={width}
            min={CUSTOM_PAPER[0]}
            max={CUSTOM_PAPER[1]}
            onChange={(w) => set({ custom: [w, height] })}
          />
          <Millimetres
            label="Height"
            value={height}
            min={CUSTOM_PAPER[0]}
            max={CUSTOM_PAPER[1]}
            onChange={(h) => set({ custom: [width, h] })}
          />
        </>
      )}
      <Choice
        label="Orientation"
        value={options.orientation}
        labels={ORIENTATION_LABELS}
        onChange={(orientation) => set({ orientation })}
      />
      <Millimetres
        label="Margin"
        value={options.margin}
        min={0}
        max={MAX_MARGIN}
        onChange={(margin) => set({ margin })}
      />
      <Choice
        label="Copies"
        value={options.copies}
        labels={COPIES_LABELS}
        onChange={(copies) => set({ copies })}
      />
      <Choice
        label="Sides"
        value={options.sides}
        labels={SIDES_LABELS}
        onChange={(sides) => set({ sides })}
      />
      {options.sides === 'both' && (
        <Choice
          label="Printer turns the paper on its"
          value={options.flip}
          labels={FLIP_LABELS}
          onChange={(flip) => set({ flip })}
        />
      )}
    </div>
  );
}
