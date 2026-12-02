// The papers the print page offers, and which one a browser most likely has in its printer.

/** A paper by name, or `custom` for a size the designer types in. */
export type PaperName = 'a4' | 'letter' | 'a3' | 'tabloid' | 'custom';

/** Width and height in millimetres, portrait. */
export type PaperSize = [number, number];

export const PAPERS: Readonly<
  Record<Exclude<PaperName, 'custom'>, { label: string; size: PaperSize }>
> = {
  a4: { label: 'A4', size: [210, 297] },
  letter: { label: 'Letter', size: [215.9, 279.4] },
  a3: { label: 'A3', size: [297, 420] },
  tabloid: { label: 'Tabloid (11 × 17 in)', size: [279.4, 431.8] },
};

/** Countries whose printers take Letter rather than A4. */
const LETTER_REGIONS = new Set([
  'US',
  'CA',
  'MX',
  'PH',
  'CL',
  'CO',
  'VE',
  'PR',
  'GT',
  'CR',
  'PA',
  'DO',
  'SV',
  'NI',
  'HN',
  'BZ',
]);

/**
 * The paper to start with, from the browser's languages (`navigator.languages`):
 * Letter when the first language that names a country names a Letter country, else A4.
 */
export function likelyPaper(languages: readonly string[]): 'a4' | 'letter' {
  for (const language of languages) {
    const region = language.split(/[-_]/)[1]?.toUpperCase();
    if (region && /^[A-Z]{2}$/.test(region)) return LETTER_REGIONS.has(region) ? 'letter' : 'a4';
  }
  return 'a4';
}
