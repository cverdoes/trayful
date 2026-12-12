// The Tray's model: one component's inventory entries, as the designer edits them.
// Pure, so what each edit writes can be tested.
import {
  coerceValue,
  componentFields,
  imageRefs,
  PLAYER_FIELD,
  slugify,
  type Asset,
  type ComponentType,
  type NormalizedField,
  type Scalar,
} from '@trayful/formats/browser';

export type Values = Record<string, Scalar>;

/** An inventory entry without `component`, which the Tray it is in decides. */
export interface TrayEntry {
  count?: number;
  deck?: string;
  data?: Values;
  items?: Values[];
  from?: string;
  /** The Google Sheet the CSV file in `from` is pulled from. */
  sheet?: string;
  each?: Record<string, Scalar[]>;
  /** Part of the player kit: one set per player colour, `count` copies per player. */
  kit?: boolean;
}

/** A CSV file: its header row, and the rows below it. */
export interface CsvTable {
  header: string[];
  rows: string[][];
}

/** One component's entries, and the CSV files they read rows from, by file. */
export interface TrayData {
  entries: TrayEntry[];
  tables: Record<string, CsvTable>;
}

/** The tray with only the CSV files its entries read, as saving it sends them. */
export function withUsedTables(tray: TrayData): TrayData {
  const used = new Set(tray.entries.flatMap((e) => (e.from === undefined ? [] : [e.from])));
  const tables = Object.entries(tray.tables).filter(([file]) => used.has(file));
  return { ...tray, tables: Object.fromEntries(tables) };
}

/**
 * How an entry makes its designs: typed in as rows, every combination of some
 * values, or a row of a CSV file each.
 */
export type EntryShape = 'rows' | 'each' | 'csv';

export function shapeOf(entry: TrayEntry): EntryShape {
  if (entry.each) return 'each';
  return entry.from === undefined ? 'rows' : 'csv';
}

/**
 * The designs typed into an entry, a row each. The inventory writes a single
 * design as the entry's `data` and several as its `items`; the Tray shows both
 * as rows.
 */
export function designRows(entry: TrayEntry): Values[] {
  return entry.items ?? [entry.data ?? {}];
}

/**
 * The entry with its typed designs changed. A single design with no copies of
 * its own stays the entry's `data`, as a hand-written inventory has it; more
 * rows, or a row's own copies, make them `items`.
 */
export function withDesignRows(entry: TrayEntry, rows: Values[]): TrayEntry {
  if (entry.items) return { ...entry, items: rows };
  const [only] = rows;
  if (rows.length === 1 && only?.count === undefined) return withKey(entry, 'data', nonEmpty(only));
  return { ...withKey(entry, 'data', undefined), items: rows };
}

/** A field the Tray fills in for each design. */
export interface Column {
  name: string;
  field: NormalizedField;
}

/**
 * The fields each design fills in: the tile first, when the component picks one.
 * A player's colour is no column, as the player kit gives it, unless the component
 * declares a field of that name of its own.
 */
export function columnsOf(type: ComponentType): Column[] {
  return Object.entries(componentFields(type))
    .filter(([name]) => name !== PLAYER_FIELD || type.fields?.[name] !== undefined)
    .map(([name, field]) => ({ name, field }))
    .sort((a, b) => Number(b.name === 'tile') - Number(a.name === 'tile'));
}

/** The image each component picks a tile of, when it picks one. */
export function tiledImage(type: ComponentType, images: Record<string, Asset>): Asset | undefined {
  const picked = imageRefs(type).find(
    ({ ref }) => typeof ref === 'object' && ref.tile === 'instance',
  );
  return picked && typeof picked.ref === 'object' ? images[picked.ref.asset] : undefined;
}

/** One design per tile of an image, as a deck named after the component. */
export function everyTile(type: ComponentType, image: Asset): TrayEntry {
  const tiles = Array.from({ length: image.rows * image.cols }, (_, i) => i);
  return { deck: deckName(type), each: { tile: tiles } };
}

/** A deck name that suits the component: its name as a slug. */
export function deckName(type: ComponentType): string {
  return slugify(type.name ?? type.id) || 'deck';
}

/**
 * Which settings of an entry the Tray shows beside its designs. The deck's name
 * only matters to tell a component's sets apart, so it shows when there are
 * several; one set is stacked as a deck or not from the entry's menu. The number
 * of copies shows where there is no copies column to give it in: for a component
 * with no fields, for every combination, and for a CSV file with no such column.
 * An entry that already gives its own number keeps showing it, as the default for
 * rows that give none.
 */
export function entrySettings(
  entry: TrayEntry,
  sets: number,
  columns: readonly Column[],
  tables: Record<string, CsvTable>,
): { deck: boolean; copies: 'plain' | 'each' | 'default' | undefined } {
  const deck = sets > 1;
  switch (shapeOf(entry)) {
    case 'each':
      return { deck, copies: 'each' };
    case 'rows':
      if (columns.length === 0) return { deck, copies: 'plain' };
      return { deck, copies: entry.count === undefined ? undefined : 'default' };
    case 'csv': {
      const table = tables[entry.from!];
      if (table && copiesColumn(table) < 0) return { deck, copies: 'each' };
      return { deck, copies: entry.count === undefined ? undefined : 'default' };
    }
  }
}

/** Where a CSV table's copies column is, or -1 when it has none. */
export function copiesColumn(table: CsvTable): number {
  return table.header.findIndex((name) => COPIES_NAMES.has(name));
}

/** The reserved column names that give a design's number of copies. */
const COPIES_NAMES = new Set(['copies', 'count']);

/** Whether any of a component's entries is part of the player kit. */
export function inKit(entries: readonly TrayEntry[]): boolean {
  return entries.some((entry) => entry.kit);
}

/**
 * A component's entries put in the player kit, or taken out of it. Every entry
 * that can be goes in, since a kit cannot make every combination; a component
 * with none such gets one design in the kit.
 */
export function withKit(entries: readonly TrayEntry[], kit: boolean): TrayEntry[] {
  if (!kit) return entries.map((entry) => withKey(entry, 'kit', undefined));
  const fits = entries.filter((entry) => !entry.each);
  if (fits.length === 0) return [...entries, { kit: true }];
  return entries.map((entry) => (entry.each ? entry : { ...entry, kit: true }));
}

/** A new, empty entry of a shape: one design to fill in, or no values to combine yet. */
export function newEntry(shape: Exclude<EntryShape, 'csv'>): TrayEntry {
  return shape === 'each' ? { each: {} } : {};
}

/** `values` with one key set, or taken out when `value` is undefined; undefined when empty. */
export function withValue(
  values: Values | undefined,
  key: string,
  value: Scalar | undefined,
): Values | undefined {
  return nonEmpty(withEntry(values ?? {}, key, value));
}

/** Values, or undefined when there are none. */
function nonEmpty(values: Values | undefined): Values | undefined {
  return values && Object.keys(values).length ? values : undefined;
}

/** `entry` with one key set, or taken out when `value` is undefined. */
export function withKey<K extends keyof TrayEntry>(
  entry: TrayEntry,
  key: K,
  value: TrayEntry[K] | undefined,
): TrayEntry {
  return withEntry<unknown>({ ...entry }, key, value);
}

/** A record with one key set, or taken out when `value` is undefined. */
export function withEntry<T>(
  record: Readonly<Record<string, T>>,
  key: string,
  value: T | undefined,
): Record<string, T> {
  const others = Object.entries(record).filter(([k]) => k !== key);
  return Object.fromEntries(value === undefined ? others : [...others, [key, value]]);
}

/** A list with one element replaced, or taken out when `value` is undefined. */
export function replaced<T>(list: readonly T[], index: number, value: T | undefined): T[] {
  return value === undefined
    ? list.filter((_, i) => i !== index)
    : list.map((item, i) => (i === index ? value : item));
}

/** A CSV table with a column added at the end, empty in every row. */
export function withColumn(table: CsvTable, name: string): CsvTable {
  return { header: [...table.header, name], rows: table.rows.map((row) => [...row, '']) };
}

/** A CSV table without one of its columns. */
export function withoutColumn(table: CsvTable, index: number): CsvTable {
  return {
    header: replaced(table.header, index, undefined),
    rows: table.rows.map((row) => replaced(row, index, undefined)),
  };
}

/**
 * What to name a new column of a CSV table: the first field it has no column for
 * yet, then the copies column.
 */
export function nextColumn(table: CsvTable, columns: Column[]): string {
  const field = columns.find(({ name }) => !table.header.includes(name))?.name;
  return field ?? (copiesColumn(table) < 0 ? 'copies' : '');
}

/** How many designs an entry makes, before each is copied `count` times. */
export function designCount(entry: TrayEntry, tables: Record<string, CsvTable>): number {
  switch (shapeOf(entry)) {
    case 'rows':
      return designRows(entry).length;
    case 'each':
      return Object.values(entry.each!).reduce((n, values) => n * values.length, 1);
    case 'csv':
      return tables[entry.from!]?.rows.length ?? 0;
  }
}

/**
 * How many pieces an entry puts in the box: each design as many times as its own
 * number of copies says, or the entry's when it has none.
 */
export function pieceCount(entry: TrayEntry, tables: Record<string, CsvTable>): number {
  const copies = entry.count ?? 1;
  const sum = (own: unknown[]) =>
    own.reduce<number>((n, count) => n + (typeof count === 'number' ? count : copies), 0);
  switch (shapeOf(entry)) {
    case 'rows':
      return sum(designRows(entry).map((row) => row.count));
    case 'each':
      return designCount(entry, tables) * copies;
    case 'csv': {
      const table = tables[entry.from!] ?? { header: [], rows: [] };
      const at = copiesColumn(table);
      // An empty or unreadable cell leaves the number to the entry.
      return sum(
        table.rows.map((row) => (/^\d+$/.test(row[at] ?? '') ? Number(row[at]) : undefined)),
      );
    }
  }
}

/**
 * What an entry makes, in a few words: its designs, and the pieces in the box, which
 * for the player kit are its pieces for one player times the number of players.
 */
export function entrySummary(
  entry: TrayEntry,
  tables: Record<string, CsvTable>,
  players: number,
): string {
  const designs = designCount(entry, tables);
  const pieces = pieceCount(entry, tables);
  const made = `${designs} ${designs === 1 ? 'variant' : 'variants'}`;
  return entry.kit
    ? `${made} · ${pieces} per player · ${pieces * players} in the box`
    : `${made} · ${pieces} in the box`;
}

/** A CSV cell as a value of its field's kind; a row's copies are a number. */
export function typedValue(name: string, text: string, field: NormalizedField | undefined): Scalar {
  const kind: NormalizedField | undefined =
    field ?? (COPIES_NAMES.has(name) ? { type: 'int', optional: true } : undefined);
  const coerced = kind ? coerceValue(kind, text, true) : { value: text };
  return 'value' in coerced ? coerced.value : text;
}

/**
 * A CSV entry with the file's rows brought into the inventory as typed designs.
 * A cell becomes a value of its field's kind, a number for a whole-number field;
 * text that does not fit stays as it is, for the project's checks to report. An
 * empty cell gives no value, as in the file.
 */
export function broughtIn(entry: TrayEntry, table: CsvTable, columns: Column[]): TrayEntry {
  const fields = new Map(columns.map(({ name, field }) => [name, field]));
  const items = table.rows.map((row) =>
    Object.fromEntries(
      table.header
        .map((name, j): [string, string] => [name, row[j] ?? ''])
        .filter(([name, text]) => name !== '' && text !== '')
        .map(([name, text]): [string, Scalar] => [
          rowKey(name, fields),
          typedValue(name, text, fields.get(name)),
        ]),
    ),
  );
  return { ...withKey(withKey(entry, 'from', undefined), 'sheet', undefined), items };
}

/**
 * The key a CSV column has in a typed row: its own name, but `count` for the
 * copies column, as rows typed into the inventory give their copies, beside the
 * entry's own `count`. A field of the component keeps its name.
 */
function rowKey(name: string, fields: ReadonlyMap<string, unknown>): string {
  return COPIES_NAMES.has(name) && !fields.has(name) ? 'count' : name;
}

/**
 * The field values of one design of an entry: a typed row, or a row of its CSV file
 * read the way its fields say, numbers as numbers. Undefined for a row that is gone.
 */
export function designData(
  entry: TrayEntry,
  tables: Record<string, CsvTable>,
  columns: Column[],
  row: number,
): Values | undefined {
  if (shapeOf(entry) === 'rows') return designRows(entry)[row];
  const table = entry.from === undefined ? undefined : tables[entry.from];
  const cells = table?.rows[row];
  if (!table || !cells) return undefined;
  const values: Values = {};
  table.header.forEach((name, j) => {
    const cell = cells[j] ?? '';
    if (cell === '') return;
    const type = columns.find((c) => c.name === name)?.field.type;
    const number = Number(cell);
    values[name] = (type === 'int' || type === 'number') && Number.isFinite(number) ? number : cell;
  });
  return values;
}
