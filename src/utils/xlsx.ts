/**
 * Minimal .xlsx (Office Open XML) writer, pure JS (unit-tested).
 *
 * An .xlsx file is a zip of XML parts. This writes only what we need: several sheets,
 * text / number / formula cells, a fixed set of named styles, column widths, a frozen
 * header row and an autofilter. Strings are written inline (no shared-strings table),
 * which Excel, Google Sheets, Numbers and LibreOffice all read.
 *
 * Text cells are always stored as text, so a value like "=SUM(A1)" never becomes a formula.
 */
import { strToU8, zipSync } from 'fflate';

export type CellStyle =
  | 'title'
  | 'subtitle'
  | 'header'
  | 'headerRight'
  | 'date'
  | 'money'
  | 'moneyBold'
  | 'bold'
  | 'integer'
  | 'integerBold'
  | 'percent'
  | 'percentBold'
  | 'wrap';

export type Cell =
  | null
  | string
  | number
  | { value: string | number; style?: CellStyle; formula?: string };

export type Sheet = {
  name: string;
  /** Column widths in characters, left to right. */
  columns: number[];
  rows: Cell[][];
  /** 1-based row number of the table header: rows up to it stay visible when scrolling. */
  freezeRows?: number;
  /** Autofilter range, e.g. "A4:D20". */
  autoFilter?: string;
};

export type Workbook = {
  sheets: Sheet[];
  /** Number format for money cells, e.g. `"€"#,##0.00`. */
  moneyFormat: string;
};

// Order = cellXfs index in styles.xml (index 0 is the default style).
const STYLE_INDEX: Record<CellStyle, number> = {
  title: 1,
  subtitle: 2,
  header: 3,
  headerRight: 4,
  date: 5,
  money: 6,
  moneyBold: 7,
  bold: 8,
  integer: 9,
  integerBold: 10,
  percent: 11,
  percentBold: 12,
  wrap: 13,
};

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Escape text for XML, dropping control characters XML 1.0 forbids. */
export function escapeXml(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 0 → "A", 25 → "Z", 26 → "AA". */
export function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

/** 'YYYY-MM-DD' → Excel date serial (days since 1899-12-30), timezone-independent. */
export function excelDate(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

function cellXml(cell: Cell, ref: string): string {
  if (cell === null || cell === '') return '';
  const { value, style, formula } =
    typeof cell === 'object' ? cell : { value: cell, style: undefined, formula: undefined };
  const s = style ? ` s="${STYLE_INDEX[style]}"` : '';
  // An empty but styled cell keeps its border / fill (e.g. the gaps in a totals row).
  if (value === '' && !formula) return s ? `<c r="${ref}"${s}/>` : '';
  if (formula) {
    const cached = typeof value === 'number' ? `<v>${value}</v>` : '';
    return `<c r="${ref}"${s}><f>${escapeXml(formula)}</f>${cached}</c>`;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? `<c r="${ref}"${s}><v>${value}</v></c>` : '';
  }
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function sheetXml(sheet: Sheet): string {
  const cols = sheet.columns
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  const rows = sheet.rows
    .map((row, r) => {
      const cells = row.map((cell, c) => cellXml(cell, `${columnName(c)}${r + 1}`)).join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  const pane = sheet.freezeRows
    ? `<pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/>`
    : '';
  return (
    XML_HEAD +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>` +
    `<cols>${cols}</cols>` +
    `<sheetData>${rows}</sheetData>` +
    (sheet.autoFilter ? `<autoFilter ref="${sheet.autoFilter}"/>` : '') +
    '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
    '<pageSetup orientation="portrait"/>' +
    '</worksheet>'
  );
}

function stylesXml(moneyFormat: string): string {
  // numFmt 164 = date, 165 = money, 166 = percent with one decimal. 3 = built-in "#,##0".
  const xf = (numFmt: number, font: number, fill = 0, border = 0, align = '') =>
    `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"` +
    `${numFmt ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}` +
    `${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}` +
    (align ? ` applyAlignment="1"><alignment ${align}/></xf>` : '/>');
  return (
    XML_HEAD +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="3">' +
    '<numFmt numFmtId="164" formatCode="ddd d mmm yyyy"/>' +
    `<numFmt numFmtId="165" formatCode="${escapeXml(moneyFormat)}"/>` +
    '<numFmt numFmtId="166" formatCode="0.0%"/>' +
    '</numFmts>' +
    '<fonts count="4">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' + // 0 normal
    '<font><b/><sz val="11"/><name val="Calibri"/></font>' + // 1 bold
    '<font><b/><sz val="16"/><name val="Calibri"/></font>' + // 2 title
    '<font><sz val="10"/><color rgb="FF60646C"/><name val="Calibri"/></font>' + // 3 muted
    '</fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF0F0F3"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left/><right/><top/><bottom style="thin"><color rgb="FF8B8D98"/></bottom><diagonal/></border>' +
    '<border><left/><right/><top style="thin"><color rgb="FF8B8D98"/></top><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="14">' +
    xf(0, 0) + //                                     0 default
    xf(0, 2) + //                                     1 title
    xf(0, 3) + //                                     2 subtitle
    xf(0, 1, 2, 1) + //                               3 header
    xf(0, 1, 2, 1, 'horizontal="right"') + //         4 header, right-aligned
    xf(164, 0, 0, 0, 'horizontal="left"') + //        5 date
    xf(165, 0) + //                                   6 money
    xf(165, 1, 0, 2) + //                             7 money total
    xf(0, 1, 0, 2) + //                               8 bold total label
    xf(3, 0) + //                                     9 integer
    xf(3, 1, 0, 2) + //                               10 integer total
    xf(166, 0) + //                                   11 percent
    xf(166, 1, 0, 2) + //                             12 percent total
    xf(0, 0, 0, 0, 'vertical="top" wrapText="1"') + // 13 wrapped text
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  );
}

/** Sheet names: max 31 chars, none of : \ / ? * [ ], unique. */
function safeSheetName(name: string): string {
  return name.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31) || 'Sheet';
}

export function buildXlsx(workbook: Workbook): Uint8Array {
  const names = workbook.sheets.map((s) => safeSheetName(s.name));
  const sheetsXml = names
    .map((name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  const filterNames = workbook.sheets
    .map((s, i) => {
      if (!s.autoFilter) return '';
      const [from, to] = s.autoFilter.split(':').map((ref) => ref.replace(/([A-Z]+)(\d+)/, '$$$1$$$2'));
      return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${escapeXml(names[i].replace(/'/g, "''"))}'!${from}:${to}</definedName>`;
    })
    .join('');

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      XML_HEAD +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        names
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      XML_HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      XML_HEAD +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<bookViews><workbookView/></bookViews><sheets>${sheetsXml}</sheets>` +
        (filterNames ? `<definedNames>${filterNames}</definedNames>` : '') +
        '</workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      XML_HEAD +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        names
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ),
    'xl/styles.xml': strToU8(stylesXml(workbook.moneyFormat)),
  };
  workbook.sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet));
  });

  return zipSync(files, { level: 6 });
}
