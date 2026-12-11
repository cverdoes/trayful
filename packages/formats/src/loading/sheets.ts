// Google Sheets links, as an inventory entry's `sheet` gives them. A sheet that
// anyone with the link can view can be read as CSV without signing in.

import { SHEET_LINK_START } from '../schemas/index.js';

/**
 * Where a sheet link's tab can be read as CSV, or undefined when the link is not
 * to a Google Sheets document. The tab is the link's `gid`, or the first tab.
 * Links to a sheet published to the web (`/d/e/…`) read through its published copy.
 */
export function sheetCsvUrl(link: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || url.host !== 'docs.google.com' || url.username) return undefined;
  const match = /^\/spreadsheets\/d\/(e\/)?([\w-]+)/.exec(url.pathname);
  if (!match) return undefined;
  const [, published, id] = match;
  const gid = sheetTab(url);
  const csv = new URL(
    published ? `${SHEET_LINK_START}e/${id}/pub` : `${SHEET_LINK_START}${id}/export`,
  );
  csv.searchParams.set(published ? 'output' : 'format', 'csv');
  if (gid) csv.searchParams.set('gid', gid);
  return csv;
}

/** The tab a link points at: `gid` in its query or after its `#`. */
function sheetTab(url: URL): string | undefined {
  const hash = new URLSearchParams(url.hash.slice(1));
  const gid = url.searchParams.get('gid') ?? hash.get('gid');
  return gid && /^\d+$/.test(gid) ? gid : undefined;
}
