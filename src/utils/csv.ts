/**
 * Minimal RFC 4180 CSV writer (pure, unit-tested).
 *
 * - Fields containing a comma, quote, CR or LF are quoted; quotes are doubled.
 * - Lines end with CRLF, which Excel and Google Sheets both expect.
 * - Text that a spreadsheet would run as a formula (=, +, -, @, tab, CR) is prefixed
 *   with an apostrophe, so a note like "=HYPERLINK(...)" stays plain text.
 *   Numbers are written as numbers and never prefixed.
 */
export type CsvValue = string | number | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function escapeCsvField(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'number' ? String(value) : value;
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return [header, ...rows].map((row) => row.map(escapeCsvField).join(',')).join('\r\n') + '\r\n';
}
