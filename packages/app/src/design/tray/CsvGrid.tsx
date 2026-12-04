// A CSV file an inventory entry reads, edited in the Tray as a spreadsheet: its
// header row names the fields, and each row below it is a design. The keys and
// pasting work as in a spreadsheet; see GridFrame.tsx and grid.ts.
import { Icon } from '../../ui/Icon';
import { columnWidths, pastedInto, type Cell } from './grid';
import { ColumnEdge, GridCell } from './GridCell';
import { AddRow, GridFrame, RowHead } from './GridFrame';
import { ImageCell } from './ImageCell';
import {
  nextColumn,
  replaced,
  withColumn,
  withoutColumn,
  type Column,
  type CsvTable,
} from './tray';

/** Reports a changed table; `alone` makes the change a step of its own to undo, as a paste is. */
type TableChange = (table: CsvTable, alone?: boolean) => void;

/** A CSV file's header and rows as a grid of cells, with columns and rows to add and remove. */
export function CsvGrid({
  table,
  columns,
  onChange,
  onFocusRow,
}: Readonly<{
  table: CsvTable;
  /** The component's fields: new columns are named after them, and a field with choices gets a drop-down. */
  columns: Column[];
  onChange: TableChange;
  onFocusRow?: (row: number) => void;
}>) {
  const setRows = (rows: string[][]) => onChange({ ...table, rows });
  // Several cells pasted at once fill the cells from the one pasted in.
  const paste = (at: Cell, text: string) => {
    const next = pastedInto(table, at, text);
    if (next) onChange(next, true);
    return next !== undefined;
  };
  return (
    <GridFrame
      onFocusRow={onFocusRow}
      widths={columnWidths(table, columns)}
      size={{ rows: table.rows.length, cols: table.header.length, header: true }}
      trailing
      onPaste={paste}
      cellText={({ row, col }) => (row < 0 ? table.header : (table.rows[row] ?? []))[col] ?? ''}
    >
      <CsvHeader table={table} columns={columns} onChange={onChange} />
      <tbody>
        {table.rows.map((row, i) => (
          // Rows have no id of their own; their place is what identifies them here.
          <tr key={i}>
            <RowHead index={i} onRemove={() => setRows(replaced(table.rows, i, undefined))} />
            {table.header.map((name, j) => (
              <GridCell key={j} at={{ row: i, col: j }}>
                <CsvCell
                  column={columns.find((c) => c.name === name)}
                  label={`${columnName(table, j)}, row ${i + 1}`}
                  value={row[j] ?? ''}
                  onChange={(cell) => setRows(replaced(table.rows, i, replaced(row, j, cell)))}
                />
              </GridCell>
            ))}
            <td />
          </tr>
        ))}
      </tbody>
      <AddRow
        span={table.header.length + 2}
        onAdd={() => setRows([...table.rows, table.header.map(() => '')])}
      />
    </GridFrame>
  );
}

/** A cell's text: typed, or picked from a drop-down when its column's field has choices. */
function CsvCell({
  column,
  label,
  value,
  onChange,
}: Readonly<{
  /** The component's field this column fills in, if it is one. */
  column?: Column;
  label: string;
  value: string;
  onChange: (value: string) => void;
}>) {
  if (column?.field.type === 'image') {
    return (
      <ImageCell
        field={column.name}
        value={value}
        label={label}
        onChange={(image) => onChange(image ?? '')}
      />
    );
  }
  const choices = column?.field.enum;
  if (!choices) {
    return (
      <input
        type="text"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  const options = choices.map(String);
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {/* What the file has stays on offer, even when the field has no such choice. */}
      {!options.includes(value) && <option value={value}>{value}</option>}
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

/** The header row: a name per column, and columns to add and remove. */
function CsvHeader({
  table,
  columns,
  onChange,
}: Readonly<{ table: CsvTable; columns: Column[]; onChange: TableChange }>) {
  return (
    <thead>
      <tr>
        <th aria-hidden="true" />
        {table.header.map((h, j) => (
          // A column's name changes as it is typed, so its place identifies it here.
          <GridCell key={j} at={{ row: -1, col: j }} header>
            <div className="grid-head">
              <input
                type="text"
                aria-label={`Name of column ${j + 1}`}
                value={h}
                onChange={(e) =>
                  onChange({ ...table, header: replaced(table.header, j, e.target.value) })
                }
              />
              <button
                type="button"
                className="grid-remove"
                aria-label={`Remove column ${columnName(table, j)}`}
                title="Remove column"
                onClick={() => onChange(withoutColumn(table, j))}
              >
                <Icon name="x" />
              </button>
            </div>
            <ColumnEdge col={j} name={columnName(table, j)} />
          </GridCell>
        ))}
        <th>
          <button
            type="button"
            className="grid-add-column"
            aria-label="Add column"
            title="Add column"
            onClick={() => onChange(withColumn(table, nextColumn(table, columns)))}
          >
            <Icon name="plus" />
          </button>
        </th>
      </tr>
    </thead>
  );
}

/** A column's name as its header has it, or its place when the header cell is empty. */
function columnName(table: CsvTable, index: number): string {
  const name = table.header[index] ?? '';
  return name === '' ? `column ${index + 1}` : name;
}
