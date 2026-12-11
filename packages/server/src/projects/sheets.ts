// Pulling an inventory entry's Google Sheet into the CSV file it reads. Only
// sheets anyone with the link can view: nothing signs in, and nothing is stored
// but the CSV file, which stays the project's truth.
import { csvTable, csvText, sheetCsvUrl } from '@trayful/formats';
import { checkLimits } from '../play/limits.js';
import { AuthoringError, commit, inside, oneAtATime } from './authoring.js';
import { readTray, type Tray } from './tray.js';
import type { Workspace } from './workspace.js';

/** Where Google serves a sheet's CSV from: the export link, then the file it redirects to. */
const SHEET_HOSTS = /^(?:docs\.google\.com|[\w-]+\.googleusercontent\.com)$/;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 8 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

const NOT_SHARED =
  'Google asked to sign in, so the sheet is not open to Trayful. In Google Sheets, choose Share and set General access to "Anyone with the link" can view.';

/** An entry's CSV file and the sheet it is pulled from. */
interface Linked {
  from: string;
  sheet: string;
}

function linked(entry: Record<string, unknown> | undefined): Linked {
  if (typeof entry?.from !== 'string' || typeof entry.sheet !== 'string') {
    throw new AuthoringError('Only an entry that reads a CSV file and names a sheet can pull it.');
  }
  return { from: entry.from, sheet: entry.sheet };
}

/** The CSV text of the sheet a link points at, following Google's redirects to its own hosts only. */
export async function fetchSheet(link: string): Promise<string> {
  let url = sheetCsvUrl(link);
  if (!url) throw new AuthoringError(`"${link}" is not a Google Sheets link.`);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await request(url);
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      url = new URL(location, url);
      // Anywhere else, such as the sign-in page, means the sheet is not shared.
      if (url.protocol !== 'https:' || !SHEET_HOSTS.test(url.host))
        throw new AuthoringError(NOT_SHARED);
      continue;
    }
    return csvBody(response);
  }
  throw new AuthoringError('Google Sheets redirected too many times. Try again later.');
}

async function request(url: URL): Promise<Response> {
  try {
    return await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new AuthoringError(`Could not reach Google Sheets (${reason}).`);
  }
}

async function csvBody(response: Response): Promise<string> {
  if (response.status === 401 || response.status === 403) throw new AuthoringError(NOT_SHARED);
  if (response.status === 404) {
    throw new AuthoringError('Google Sheets has no such sheet or tab. Check the link.');
  }
  if (!response.ok) {
    throw new AuthoringError(`Google Sheets answered ${response.status}. Try again later.`);
  }
  // A page instead of CSV is Google's sign-in or an error page.
  if (!response.headers.get('content-type')?.startsWith('text/csv')) {
    throw new AuthoringError(NOT_SHARED);
  }
  if (Number(response.headers.get('content-length') ?? 0) > MAX_BYTES) throw tooLarge();
  const text = await response.text();
  if (Buffer.byteLength(text) > MAX_BYTES) throw tooLarge();
  return text;
}

const tooLarge = () =>
  new AuthoringError(`The sheet is larger than ${MAX_BYTES / 1024 / 1024} MB of CSV.`);

async function writeSheet(
  workspace: Workspace,
  projectId: string,
  type: string,
  pulled: Linked & { index: number; text: string },
): Promise<Tray> {
  const project = workspace.project(projectId);
  // The entry may have changed while the sheet was on its way.
  const now = linked((await readTray(workspace, projectId, type)).entries[pulled.index]);
  if (now.from !== pulled.from || now.sheet !== pulled.sheet) {
    throw new AuthoringError('The entry changed while its sheet was being pulled. Pull again.');
  }
  if (!pulled.from.toLowerCase().endsWith('.csv')) {
    throw new AuthoringError(`"${pulled.from}" is not a .csv file.`);
  }
  inside(project.dir, pulled.from);
  // Written the way the Tray writes CSV, so a pull of an unchanged sheet changes nothing.
  const content = csvText(csvTable(pulled.text));
  await checkLimits(workspace.limits, {
    kind: 'file',
    project: projectId,
    bytes: Buffer.byteLength(content),
  });
  await commit(workspace, projectId, [{ file: pulled.from, content }]);
  return readTray(workspace, projectId, type);
}

const saveSheet = oneAtATime(writeSheet);

/**
 * Replaces the rows of an entry's CSV file, by the entry's place among the
 * component's entries, with its sheet's. A sheet that breaks the project is
 * undone and reported, like any other change.
 */
export async function pullSheet(
  workspace: Workspace,
  projectId: string,
  type: string,
  index: number,
): Promise<Tray> {
  const entry = linked((await readTray(workspace, projectId, type)).entries[index]);
  const text = await fetchSheet(entry.sheet);
  return saveSheet(workspace, projectId, type, { ...entry, index, text });
}
