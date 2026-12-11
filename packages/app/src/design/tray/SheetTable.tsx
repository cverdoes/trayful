// The rows of a CSV file pulled from a Google Sheet, shown but not edited: the
// next pull replaces the file, so edits are made in the sheet.
import type { CsvTable } from './tray';

/** A CSV file's header and rows as a table to read, with each row's number. */
export function SheetTable({ table }: Readonly<{ table: CsvTable }>) {
  return (
    <div className="tray-grid tray-grid-pulled">
      <table>
        <thead>
          <tr>
            <th aria-label="Row" />
            {table.header.map((name, j) => (
              <th key={j}>{name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            // Rows have no id of their own; their place is what identifies them here.
            <tr key={i}>
              <th scope="row">{i + 1}</th>
              {table.header.map((_, j) => (
                <td key={j}>{row[j] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
