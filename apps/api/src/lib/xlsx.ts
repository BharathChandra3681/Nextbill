import ExcelJS from 'exceljs';
import { Decimal } from '@billing/shared';
import type { Report } from '../services/reports';

const money = (minor: unknown) =>
  minor === null || minor === undefined || minor === ''
    ? null
    : Number(new Decimal(Number(minor)).div(100).toFixed(2));

export async function reportToXlsx(reports: Report[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Billing';
  for (const r of reports) {
    const ws = wb.addWorksheet(r.title.slice(0, 31).replace(/[\\/*?:[\]]/g, '-'));
    ws.columns = r.columns.map((c) => ({
      header: c.label,
      key: c.key,
      width: Math.max(12, c.label.length + 2),
    }));
    ws.getRow(1).font = { bold: true };
    for (const row of r.rows) {
      ws.addRow(
        Object.fromEntries(
          r.columns.map((c) => [
            c.key,
            c.type === 'money' || c.type === 'inr' ? money(row[c.key]) : row[c.key],
          ]),
        ),
      );
    }
    if (r.totals) {
      const t = ws.addRow(
        Object.fromEntries(
          r.columns.map((c) => [
            c.key,
            c.type === 'money' || c.type === 'inr' ? money(r.totals![c.key]) : (r.totals![c.key] ?? null),
          ]),
        ),
      );
      t.font = { bold: true };
    }
    r.columns.forEach((c, i) => {
      if (c.type === 'money' || c.type === 'inr') ws.getColumn(i + 1).numFmt = '#,##0.00';
    });
    if (r.note) ws.addRow([]).getCell(1).value = r.note;
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function sheetsToXlsx(
  sheets: Array<{ name: string; columns: string[]; rows: Array<Array<string | number>> }>,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name);
    ws.addRow(s.columns).font = { bold: true };
    for (const r of s.rows) ws.addRow(r);
    s.columns.forEach((c, i) => (ws.getColumn(i + 1).width = Math.max(12, c.length + 2)));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
