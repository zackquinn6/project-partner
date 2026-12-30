/**
 * Clipboard text for the backup tables: tab-separated rows as Excel and Sheets
 * write them, plus reading one cell of text into a typed value.
 */

export type EditableCellValue = string | number | boolean | null;

export type EditableCellType = 'text' | 'number' | 'date' | 'time' | 'select' | 'checkbox';

export type EditableCellOption = { value: string; label: string };

export type ParsedCell = { ok: true; value: EditableCellValue } | { ok: false };

/** Quoted cells may hold tabs, line breaks, and doubled quotes. */
export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === '\t') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function toTsv(rows: string[][]): string {
  return rows
    .map((row) =>
      row.map((cell) => (/["\t\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join('\t'),
    )
    .join('\n');
}

function parseDate(text: string): string | null {
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const us = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const parts = iso ? [iso[1], iso[2], iso[3]] : us ? [us[3], us[1], us[2]] : null;
  if (!parts) return null;
  const [year, month, day] = parts.map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
}

function parseTime(text: string): string | null {
  const match = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]m)?$/i);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (meridiem === 'pm' ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Empty text reads as null. Text that does not fit the column type is rejected. */
export function parseCell(
  raw: string,
  column: { type: EditableCellType; options?: EditableCellOption[]; min?: number; max?: number },
): ParsedCell {
  const text = raw.trim();
  if (text === '') return { ok: true, value: column.type === 'checkbox' ? false : null };

  switch (column.type) {
    case 'text':
      return { ok: true, value: text };
    case 'number': {
      const cleaned = text.replace(/[$,\s]/g, '').replace(/%$/, '');
      if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return { ok: false };
      const value = Number(cleaned);
      if (column.min != null && value < column.min) return { ok: false };
      if (column.max != null && value > column.max) return { ok: false };
      return { ok: true, value };
    }
    case 'date': {
      const value = parseDate(text);
      return value ? { ok: true, value } : { ok: false };
    }
    case 'time': {
      const value = parseTime(text);
      return value ? { ok: true, value } : { ok: false };
    }
    case 'select': {
      const lower = text.toLowerCase();
      const option = column.options?.find(
        (item) => item.value.toLowerCase() === lower || item.label.toLowerCase() === lower,
      );
      return option ? { ok: true, value: option.value } : { ok: false };
    }
    case 'checkbox':
      if (/^(true|yes|y|x|1)$/i.test(text)) return { ok: true, value: true };
      if (/^(false|no|n|0)$/i.test(text)) return { ok: true, value: false };
      return { ok: false };
  }
}
