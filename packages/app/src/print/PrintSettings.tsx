// The choices along the top of the print page: paper, orientation, margin, copies and sides.
import { NumberInput, Select } from '../design/panel/controls';
import { Field } from '../ui/Field';
import {
  CUSTOM_PAPER,
  guidesFor,
  MAX_BLEED,
  MAX_MARGIN,
  type Copies,
  type FlipEdge,
  type Guides,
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
  designs: 'One of each variant',
};
const SIDES_LABELS: Record<Sides, string> = {
  both: 'Fronts and backs',
  fronts: 'Fronts only',
  backs: 'Backs only',
};
const GUIDE_LABELS: Record<Guides, string> = {
  outline: 'Dashed outline',
  marks: 'Crop marks',
  none: 'None',
};
/** With bleed, an outline would print over the pictures. */
const BLEED_GUIDE_LABELS: Record<Exclude<Guides, 'outline'>, string> = {
  marks: GUIDE_LABELS.marks,
  none: GUIDE_LABELS.none,
};
const FLIP_LABELS: Record<FlipEdge, string> = { long: 'Long edge', short: 'Short edge' };

const keys = <T extends string>(labels: Partial<Record<T, string>>) => Object.keys(labels) as T[];

/** A drop-down of fixed choices that always has a value. */
function Choice<T extends string>({
  label,
  value,
  labels,
  onChange,
}: Readonly<{
  label: string;
  value: T;
  labels: Partial<Record<T, string>>;
  onChange: (value: T) => void;
}>) {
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

/** The paper, how it is turned, and the blank edge around it. */
function PaperSettings({ options, set }: Readonly<SettingsProps>) {
  const [width, height] = options.custom;
  return (
    <>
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
    </>
  );
}

/** How far pictures run past the cut, and what shows where to cut. */
function CutSettings({ options, set }: Readonly<SettingsProps>) {
  const guides = guidesFor(options);
  return (
    <>
      <Millimetres
        label="Bleed"
        value={options.bleed}
        min={0}
        max={MAX_BLEED}
        onChange={(bleed) => set({ bleed })}
      />
      <Choice
        label="Cut guides"
        value={guides}
        labels={options.bleed > 0 ? BLEED_GUIDE_LABELS : GUIDE_LABELS}
        onChange={(g) => set({ guides: g })}
      />
    </>
  );
}

/** Which copies and sides to print, and how the printer turns the paper for the backs. */
function ContentSettings({ options, set }: Readonly<SettingsProps>) {
  return (
    <>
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
    </>
  );
}

interface SettingsProps {
  options: PrintOptions;
  set: (change: Partial<PrintOptions>) => void;
}

export function PrintSettings({
  options,
  onChange,
}: Readonly<{ options: PrintOptions; onChange: (options: PrintOptions) => void }>) {
  const set = (change: Partial<PrintOptions>) => onChange({ ...options, ...change });
  return (
    <div className="print-settings">
      <PaperSettings options={options} set={set} />
      <CutSettings options={options} set={set} />
      <ContentSettings options={options} set={set} />
    </div>
  );
}
