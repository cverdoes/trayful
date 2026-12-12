// One inventory entry in the Tray: the designs it makes, and its deck and copies
// where they matter.
import { SHEET_LINK_START, type Asset, type Scalar } from '@trayful/formats/browser';
import { Chip } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Field } from '../../ui/Field';
import type { IconName } from '../../ui/Icon';
import { Menu, type MenuItem } from '../../ui/Menu';
import { NumberInput, TextInput } from '../panel/controls';
import { CsvGrid } from './CsvGrid';
import { DesignGrid } from './DesignGrid';
import { SheetTable } from './SheetTable';
import { ListInput } from './TrayCells';
import {
  broughtIn,
  designRows,
  entrySettings,
  entrySummary,
  withDesignRows,
  shapeOf,
  withKey,
  withEntry,
  type Column,
  type CsvTable,
  type EntryShape,
  type TrayEntry,
} from './tray';

const SHAPE_TEXT: Record<Exclude<EntryShape, 'csv'>, string> = {
  rows: 'Variants',
  each: 'Every combination',
};

const SHAPE_ICON: Record<EntryShape, IconName> = { rows: 'grid', each: 'layers', csv: 'file' };

/** What an entry needs to show its designs. */
export interface EntryContext {
  columns: Column[];
  /** How many entries the component has: its sets, which decks can keep apart. */
  sets: number;
  /**
   * The name a deck of the component gets when one set is stacked as a deck;
   * undefined for a component that does not stack.
   */
  deckName?: string;
  /** How many player colours the project has, so how many sets a player kit entry makes. */
  players: number;
  /** The image the component picks tiles of, if it does. */
  image?: Asset;
  tables: Record<string, CsvTable>;
  /** A CSV file changed; `alone` makes the change a step of its own to undo. */
  onTable: (file: string, table: CsvTable, alone?: boolean) => void;
  /**
   * Moves the designs typed into an entry, by its place, to a CSV file of their
   * own. Undefined while a change is not saved: the server moves what it has saved.
   */
  onToCsv?: (entry: number) => void;
  /**
   * Pulls the Google Sheet an entry, by its place, names into its CSV file.
   * Undefined while a change is not saved, like `onToCsv`.
   */
  onPullSheet?: (entry: number) => void;
  /** A cell of a design was entered: the entry, by its place, and the design's row. */
  onFocusRow?: (entry: number, row: number) => void;
}

/** An entry as a card: what it makes in its header, its deck and copies, then its designs. */
export function TrayEntryCard({
  entry,
  index,
  context,
  onChange,
}: Readonly<{
  entry: TrayEntry;
  index: number;
  context: EntryContext;
  /** The changed entry, or undefined to take it out; `alone` makes the change a step of its own to undo. */
  onChange: (entry: TrayEntry | undefined, alone?: boolean) => void;
}>) {
  const shape = shapeOf(entry);
  const shown = shape === 'csv' ? <Chip>{entry.from}</Chip> : SHAPE_TEXT[shape];
  return (
    <Card
      label={`Entry ${index + 1}`}
      icon={SHAPE_ICON[shape]}
      title={
        <>
          {shown}
          {entry.kit && (
            <>
              {' '}
              <Chip>Player kit</Chip>
            </>
          )}
          {entry.deck !== undefined && context.sets === 1 && (
            <>
              {' '}
              <Chip>Deck</Chip>
            </>
          )}
        </>
      }
      summary={entrySummary(entry, context.tables, context.players)}
      actions={
        <Menu
          label={`Actions for entry ${index + 1}`}
          button={{ kind: 'icon', icon: 'more' }}
          items={[
            ...deckItems(entry, context, onChange),
            ...storageItems(entry, index, context, onChange),
            {
              label: 'Remove',
              icon: 'trash',
              danger: true,
              hint: 'Takes these out of the box. Undo brings them back.',
              onSelect: () => onChange(undefined),
            },
          ]}
        />
      }
    >
      <EntryFields entry={entry} index={index} context={context} onChange={onChange} />
      <EntryBody
        entry={entry}
        context={context}
        onChange={onChange}
        onFocusRow={(row) => context.onFocusRow?.(index, row)}
      />
    </Card>
  );
}

/**
 * One set of a component is stacked as a deck, or not, from its menu: the deck's
 * name only shows, to be typed, when the component has several sets.
 */
function deckItems(
  entry: TrayEntry,
  context: EntryContext,
  onChange: (entry: TrayEntry) => void,
): MenuItem[] {
  const { sets, deckName } = context;
  if (sets > 1) return [];
  if (entry.deck === undefined) {
    return deckName === undefined
      ? []
      : [
          {
            label: 'Stack as a deck',
            icon: 'layers',
            hint: 'These start face down in one pile on a new table, for setups to deal from.',
            onSelect: () => onChange({ ...entry, deck: deckName }),
          },
        ];
  }
  return [
    {
      label: 'Stop stacking as a deck',
      icon: 'layers',
      hint: `Takes them out of the deck "${entry.deck}": they start face up, one by one. A setup that deals from it stops working.`,
      onSelect: () => onChange(withKey(entry, 'deck', undefined)),
    },
  ];
}

/**
 * Where an entry's designs are kept is a choice that can change: typed designs
 * move to a CSV file of their own, and a CSV file's rows come into the inventory.
 */
function storageItems(
  entry: TrayEntry,
  index: number,
  context: EntryContext,
  onChange: (entry: TrayEntry) => void,
): MenuItem[] {
  const shape = shapeOf(entry);
  if (shape === 'csv') {
    const table = context.tables[entry.from!];
    return [
      {
        label: 'Move to inventory.yaml',
        icon: 'move',
        hint: entry.sheet
          ? 'Keeps these variants in the inventory instead, and stops pulling the sheet. The CSV file stays in the project.'
          : 'Keeps these variants in the inventory instead. The CSV file stays in the project.',
        disabled: !table,
        onSelect: () => table && onChange(broughtIn(entry, table, context.columns)),
      },
    ];
  }
  // A component with no fields has nothing to put in a file's columns.
  if (shape === 'each' || context.columns.length === 0) return [];
  return [
    {
      label: 'Move to CSV',
      icon: 'move',
      hint: context.onToCsv
        ? "Keeps these variants in a CSV file of their own, in the project's data folder."
        : 'Fix what is not saved first.',
      disabled: !context.onToCsv,
      onSelect: () => context.onToCsv?.(index),
    },
  ];
}

/** The labels of an entry's number of copies, by where the Tray shows it. */
const COPIES_LABEL = {
  plain: { own: 'Copies in the box', kit: 'Copies per player' },
  each: { own: 'Copies of each', kit: 'Copies of each, per player' },
  default: { own: 'Copies of a row with none', kit: 'Copies of a row with none, per player' },
};

/**
 * An entry's deck and copies where they matter (see `entrySettings`), and for a
 * CSV file, the Google Sheet it is pulled from.
 */
function EntryFields({
  entry,
  index,
  context,
  onChange,
}: Readonly<{
  entry: TrayEntry;
  index: number;
  context: EntryContext;
  onChange: (entry: TrayEntry) => void;
}>) {
  const csv = shapeOf(entry) === 'csv';
  const shown = entrySettings(entry, context.sets, context.columns, context.tables);
  // A component that cannot stack has no deck to name, unless the file gives one.
  const deck = shown.deck && (context.deckName !== undefined || entry.deck !== undefined);
  if (!deck && !shown.copies && !csv) return null;
  return (
    <>
      <div className="tray-fields">
        {deck && (
          <Field label="Deck">
            <TextInput
              value={entry.deck}
              placeholder="none"
              onChange={(deck) => onChange(withKey(entry, 'deck', deck))}
            />
          </Field>
        )}
        {shown.copies && (
          <Field label={COPIES_LABEL[shown.copies][entry.kit ? 'kit' : 'own']}>
            <NumberInput
              value={entry.count}
              placeholder="1"
              onChange={(count) => onChange(withKey(entry, 'count', count))}
            />
          </Field>
        )}
        {csv && (
          <Field label="Google Sheet">
            <TextInput
              value={entry.sheet}
              placeholder="Paste a share link to pull from"
              onChange={(sheet) => onChange(withKey(entry, 'sheet', sheet))}
            />
          </Field>
        )}
      </div>
      {csv && entry.sheet && <SheetBar link={entry.sheet} onPull={pull(context, index)} />}
    </>
  );
}

/** Pulls the entry's sheet, or undefined while a change is not saved. */
function pull(context: EntryContext, index: number): (() => void) | undefined {
  const { onPullSheet } = context;
  return onPullSheet && (() => onPullSheet(index));
}

/** Pulling the entry's Google Sheet into its CSV file, and opening the sheet to edit it. */
function SheetBar({ link, onPull }: Readonly<{ link: string; onPull?: () => void }>) {
  return (
    <div className="tray-sheet">
      <Button
        icon="download"
        disabled={!onPull}
        title={onPull ? undefined : 'Fix what is not saved first.'}
        onClick={onPull}
      >
        Pull from sheet
      </Button>
      {/* Only a Google Sheets link is opened: the project file could hold any text. */}
      {link.startsWith(SHEET_LINK_START) && (
        <a className="ui-button ui-button-quiet" href={link} target="_blank" rel="noreferrer">
          Open in Google Sheets
        </a>
      )}
      <span className="tray-sheet-hint">
        Edit these rows in the sheet, then pull them in. Clear the link to edit them here. The sheet
        must be shared so anyone with the link can view it.
      </span>
    </div>
  );
}

function EntryBody({
  entry,
  context,
  onChange,
  onFocusRow,
}: Readonly<{
  entry: TrayEntry;
  context: EntryContext;
  onChange: (entry: TrayEntry, alone?: boolean) => void;
  onFocusRow: (row: number) => void;
}>) {
  switch (shapeOf(entry)) {
    case 'rows':
      // A component with no fields has one design, and nothing to fill in for it.
      return context.columns.length === 0 ? null : (
        <DesignGrid
          rows={designRows(entry)}
          columns={context.columns}
          image={context.image}
          copies={entry.count ?? 1}
          onRows={(rows, alone) => onChange(withDesignRows(entry, rows), alone)}
          onFocusRow={onFocusRow}
        />
      );
    case 'each':
      return <Combinations entry={entry} context={context} onChange={onChange} />;
    case 'csv':
      // A sheet's rows are edited in the sheet: the next pull would replace them here.
      return entry.sheet ? (
        <SheetTable table={context.tables[entry.from!] ?? { header: [], rows: [] }} />
      ) : (
        <CsvGrid
          table={context.tables[entry.from!] ?? { header: [], rows: [] }}
          columns={context.columns}
          onChange={(table, alone) => context.onTable(entry.from!, table, alone)}
          onFocusRow={onFocusRow}
        />
      );
  }
}

/** A list of values per field; every combination of them is a design. */
function Combinations({
  entry,
  context,
  onChange,
}: Readonly<{ entry: TrayEntry; context: EntryContext; onChange: (entry: TrayEntry) => void }>) {
  const each = entry.each ?? {};
  const set = (name: string, values: Scalar[] | undefined) =>
    onChange({ ...entry, each: withEntry(each, name, values) });
  const { image } = context;
  return (
    <div className="tray-each">
      {context.columns.map(({ name }) => (
        <div key={name} className="tray-each-field">
          <Field label={name}>
            <ListInput values={each[name]} label={name} onChange={(values) => set(name, values)} />
          </Field>
          {name === 'tile' && image && (
            <Button
              onClick={() =>
                set(
                  name,
                  Array.from({ length: image.rows * image.cols }, (_, i) => i),
                )
              }
            >
              Every tile
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
