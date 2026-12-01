// Read CSV / Excel files and write CSV text. Used by bulk upload and export (week 6).
const { parse } = require('csv-parse/sync');
const ExcelJS = require('exceljs');

// "Sale Price " -> "sale_price" so headers match whatever case or spaces the user typed
const normaliseHeader = (h) => String(h || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

// Excel cells can be numbers, dates, formulas or rich text. Turn each into plain text.
function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (value.result !== undefined) return String(value.result); // formula
    if (value.text !== undefined) return String(value.text); // hyperlink
    if (value.richText) return value.richText.map((r) => r.text).join('');
    if (value instanceof Date) return value.toISOString();
  }
  return String(value).trim();
}

// Returns an array of row objects: [{ name: 'Milk', price: '3.50' }, ...]
async function readRows(file) {
  const name = (file.originalname || '').toLowerCase();

  if (name.endsWith('.csv')) {
    return parse(file.buffer, {
      columns: (headers) => headers.map(normaliseHeader),
      skip_empty_lines: true,
      trim: true,
      bom: true, // Excel adds an invisible BOM at the start of CSV files
      relax_column_count: true,
    });
  }

  if (name.endsWith('.xlsx')) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file.buffer);
    const sheet = wb.worksheets[0];
    if (!sheet) return [];
    const headers = [];
    sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
      headers[col] = normaliseHeader(cellText(cell.value));
    });
    const rows = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return; // header row
      const obj = {};
      let hasValue = false;
      headers.forEach((h, col) => {
        if (!h) return;
        const v = cellText(row.getCell(col).value);
        if (v !== '') hasValue = true;
        obj[h] = v;
      });
      if (hasValue) rows.push(obj);
    });
    return rows;
  }

  const err = new Error('Upload a .csv or .xlsx file');
  err.statusCode = 400;
  throw err;
}

// Write CSV text. Values with commas, quotes or new lines are wrapped in quotes.
function toCsv(headers, rows) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(',')];
  rows.forEach((r) => lines.push(headers.map((h) => esc(r[h])).join(',')));
  return `﻿${lines.join('\r\n')}`; // BOM so Excel opens it with the right characters
}

// Build an .xlsx template with a header row and one example row
async function toXlsx(headers, exampleRow) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Products');
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  if (exampleRow) sheet.addRow(headers.map((h) => exampleRow[h] ?? ''));
  sheet.columns.forEach((c) => {
    c.width = 18;
  });
  return wb.xlsx.writeBuffer();
}

module.exports = { readRows, toCsv, toXlsx, normaliseHeader };
