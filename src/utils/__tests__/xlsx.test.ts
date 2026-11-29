import { strFromU8, unzipSync } from 'fflate';

import { buildXlsx, columnName, escapeXml, excelDate, type Workbook } from '@/utils/xlsx';

const workbook: Workbook = {
  moneyFormat: '"€"#,##0.00',
  sheets: [
    {
      name: 'Expenses',
      columns: [12, 30],
      rows: [
        [{ value: 'Title', style: 'title' }],
        [{ value: 'Date', style: 'header' }, { value: 'Amount', style: 'headerRight' }],
        [{ value: excelDate('2026-10-03'), style: 'date' }, { value: 65.5, style: 'money' }],
        [{ value: '=SUM(A1) & <b>"x"</b>', style: 'wrap' }, null],
        [{ value: 'Total', style: 'bold' }, { value: 65.5, style: 'moneyBold', formula: 'SUM(B3:B3)' }],
        [{ value: '', style: 'bold' }, ''],
      ],
      freezeRows: 2,
      autoFilter: 'A2:B4',
    },
    { name: 'By: category?', columns: [10], rows: [['ok']] },
  ],
};

function unpack(wb = workbook) {
  const files = unzipSync(buildXlsx(wb));
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
}

describe('helpers', () => {
  it('names columns like a spreadsheet', () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual([
      'A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'ZZ', 'AAA',
    ]);
  });

  it('converts dates to Excel serials', () => {
    expect(excelDate('1900-03-01')).toBe(61);
    expect(excelDate('2026-10-03')).toBe(46298);
    expect(excelDate('2026-03-29')).toBe(46110); // DST change in Europe: still a whole day
  });

  it('escapes XML and drops forbidden control characters', () => {
    expect(escapeXml('a & b < c > "d"\u0001')).toBe('a &amp; b &lt; c &gt; &quot;d&quot;');
  });
});

describe('buildXlsx', () => {
  it('contains every part a spreadsheet app needs', () => {
    expect(Object.keys(unpack()).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
  });

  it('writes text as inline strings, never as formulas', () => {
    const sheet = unpack()['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain(
      '<c r="A4" s="13" t="inlineStr"><is><t xml:space="preserve">=SUM(A1) &amp; &lt;b&gt;&quot;x&quot;&lt;/b&gt;</t></is></c>',
    );
    expect(sheet).not.toContain('<f>SUM(A1)');
  });

  it('writes numbers, dates and formulas with their styles and cached values', () => {
    const sheet = unpack()['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('<c r="A3" s="5"><v>46298</v></c>');
    expect(sheet).toContain('<c r="B3" s="6"><v>65.5</v></c>');
    expect(sheet).toContain('<c r="B5" s="7"><f>SUM(B3:B3)</f><v>65.5</v></c>');
  });

  it('keeps styled empty cells and skips unstyled ones', () => {
    const sheet = unpack()['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('<row r="6"><c r="A6" s="8"/></row>');
    expect(sheet).toContain('<row r="4"><c r="A4"'); // the null in B4 is skipped
    expect(sheet).not.toContain('r="B4"');
  });

  it('freezes the header, sets widths and the autofilter', () => {
    const files = unpack();
    const sheet = files['xl/worksheets/sheet1.xml'];
    expect(sheet).toContain('<pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/>');
    expect(sheet).toContain('<col min="2" max="2" width="30" customWidth="1"/>');
    expect(sheet).toContain('<autoFilter ref="A2:B4"/>');
    expect(files['xl/workbook.xml']).toContain(
      `<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Expenses'!$A$2:$B$4</definedName>`,
    );
  });

  it('cleans sheet names and escapes the money format', () => {
    const files = unpack();
    expect(files['xl/workbook.xml']).toContain('<sheet name="By  category " sheetId="2" r:id="rId2"/>');
    expect(files['xl/styles.xml']).toContain('formatCode="&quot;€&quot;#,##0.00"');
  });

  it('keeps the style count in step with the styles defined', () => {
    const styles = unpack()['xl/styles.xml'];
    const cellXfs = styles.slice(styles.indexOf('<cellXfs'), styles.indexOf('</cellXfs>'));
    const declared = Number(/<cellXfs count="(\d+)"/.exec(cellXfs)?.[1]);
    expect(cellXfs.match(/<xf /g)).toHaveLength(declared);
  });
});
