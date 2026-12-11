import { PAYMENT_METHOD_LABELS, buildCategoryMap, findCategory, matchCategory } from './categories';
import { isValidDate, makeDate, daysInMonth } from './dates';
import { isLikelyDuplicate } from './duplicates';
import { parseAmount } from './money';
import { MAX_AMOUNT, MAX_NOTES, MAX_TEXT, TYPE_LABELS } from './transactions';
import type { Category, ISODate, Paise, PaymentMethod, Transaction, TransactionType } from './types';
import { PAYMENT_METHODS, TRANSACTION_TYPES } from './types';

// ---------------------------------------------------------------------------
// Parsing and writing CSV (RFC 4180: quoted fields, escaped quotes, CRLF/LF, BOM)
// ---------------------------------------------------------------------------

export function parseCsv(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const delimiter = detectDelimiter(input);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field.trim() === '') {
      field = '';
      inQuotes = true;
      i++;
      continue;
    }
    if (ch === delimiter) {
      row.push(field);
      field = '';
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (ch === '\r' && input[i + 1] === '\n') i++;
      i++;
      continue;
    }
    field += ch;
    i++;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // Drop fully empty lines.
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/** Detects comma, semicolon or tab from the first line (outside quotes). */
function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch in counts) counts[ch]!++;
  }
  let best = ',';
  for (const d of [';', '\t']) if (counts[d]! > counts[best]!) best = d;
  return best;
}

function escapeCell(value: string): string {
  // Guard against CSV formula injection when the file is opened in a spreadsheet.
  let v = value;
  if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(rows: ReadonlyArray<ReadonlyArray<string>>): string {
  return rows.map((r) => r.map(escapeCell).join(',')).join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export const EXPORT_HEADERS = ['Date', 'Type', 'Amount', 'Category', 'Description', 'Payment method', 'Notes', 'Split total', 'Split people'];

export function transactionsToCsv(transactions: readonly Transaction[], customCategories: readonly Category[]): string {
  const map = buildCategoryMap(customCategories);
  const rows: string[][] = [EXPORT_HEADERS];
  const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (const t of sorted) {
    rows.push([
      t.date,
      TYPE_LABELS[t.type],
      (t.amount / 100).toFixed(2),
      t.type === 'transfer' ? '' : findCategory(map, t.categoryId).name,
      t.description,
      PAYMENT_METHOD_LABELS[t.paymentMethod],
      t.notes,
      t.split ? (t.split.total / 100).toFixed(2) : '',
      t.split ? String(t.split.people) : '',
    ]);
  }
  return toCsv(rows);
}

// ---------------------------------------------------------------------------
// Import: column mapping, validation, duplicate detection, preview
// ---------------------------------------------------------------------------

export type DateFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY';
export const DATE_FORMATS: DateFormat[] = ['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY'];

export type AmountMode = 'single' | 'debit-credit';

export interface ColumnMapping {
  date: number | null;
  amount: number | null; // single amount column
  debit: number | null; // money out
  credit: number | null; // money in
  type: number | null;
  category: number | null;
  description: number | null;
  paymentMethod: number | null;
  notes: number | null;
}

export interface ImportOptions {
  hasHeader: boolean;
  dateFormat: DateFormat;
  amountMode: AmountMode;
  /** In single-amount mode without a type column: what a positive amount means. */
  positiveMeans: 'expense' | 'income';
  defaultExpenseCategory: string;
  defaultIncomeCategory: string;
  defaultPaymentMethod: PaymentMethod;
}

export const EMPTY_MAPPING: ColumnMapping = {
  date: null,
  amount: null,
  debit: null,
  credit: null,
  type: null,
  category: null,
  description: null,
  paymentMethod: null,
  notes: null,
};

const HEADER_HINTS: Record<keyof ColumnMapping, RegExp> = {
  date: /^(txn |transaction |value |posting )?date$|^date\b/i,
  amount: /^(amount|amt|amount \(inr\)|amount \(₹\)|value|inr|transaction amount)$/i,
  debit: /debit|withdrawal|dr\b|money out|paid out|spent/i,
  credit: /credit|deposit|cr\b|money in|received/i,
  type: /^(type|transaction type|txn type|dr\/cr|cr\/dr)$/i,
  category: /^(category|categories|tag|head)$/i,
  description: /description|narration|particulars|details|merchant|remarks|payee|name|title/i,
  paymentMethod: /payment|method|mode|instrument/i,
  notes: /^(notes?|memo|comment|comments)$/i,
};

/** Guesses the mapping from header names. Unknown columns are left unmapped. */
export function guessMapping(header: readonly string[]): ColumnMapping {
  const mapping: ColumnMapping = { ...EMPTY_MAPPING };
  const used = new Set<number>();
  const order: Array<keyof ColumnMapping> = ['date', 'type', 'debit', 'credit', 'amount', 'category', 'paymentMethod', 'notes', 'description'];
  for (const key of order) {
    const idx = header.findIndex((h, i) => !used.has(i) && HEADER_HINTS[key].test(h.trim()));
    if (idx >= 0) {
      mapping[key] = idx;
      used.add(idx);
    }
  }
  // A single "Amount" column beats debit/credit guesses only when those were not both found.
  if (mapping.debit !== null && mapping.credit === null) {
    if (mapping.amount === null) mapping.amount = mapping.debit;
    mapping.debit = null;
  }
  if (mapping.credit !== null && mapping.debit === null) {
    if (mapping.amount === null) mapping.amount = mapping.credit;
    mapping.credit = null;
  }
  return mapping;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function expandYear(y: number, raw: string): number {
  if (raw.length === 4) return y;
  return y >= 70 ? 1900 + y : 2000 + y;
}

/**
 * Parses a date in the chosen numeric format. Also accepts unambiguous formats regardless of the
 * choice: ISO (2026-12-11), "11-Dec-2026", "11 Dec 2026", "Dec 11, 2026". A trailing time is ignored.
 */
export function parseDateValue(raw: string, format: DateFormat): ISODate | null {
  const text = raw.trim().replace(/[T\s]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(am|pm)?\s*(z|[+-]\d{2}:?\d{2})?$/i, '').trim();
  if (!text) return null;

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (m) return validDate(Number(m[1]), Number(m[2]), Number(m[3]));

  m = /^(\d{1,2})[-/.\s]([a-z]{3,9})[-/.\s,]+(\d{2,4})$/i.exec(text);
  if (m) {
    const month = MONTHS[m[2]!.toLowerCase().slice(0, m[2]!.toLowerCase().startsWith('sept') ? 4 : 3)];
    if (!month) return null;
    return validDate(expandYear(Number(m[3]), m[3]!), month, Number(m[1]));
  }
  m = /^([a-z]{3,9})[\s-]+(\d{1,2}),?[\s-]+(\d{2,4})$/i.exec(text);
  if (m) {
    const month = MONTHS[m[1]!.toLowerCase().slice(0, 3)];
    if (!month) return null;
    return validDate(expandYear(Number(m[3]), m[3]!), month, Number(m[2]));
  }

  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(text);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = expandYear(Number(m[3]), m[3]!);
    if (format === 'MM/DD/YYYY') return validDate(y, a, b);
    return validDate(y, b, a); // DD/MM/YYYY and the ISO default both read day first here
  }
  return null;
}

function validDate(y: number, m: number, d: number): ISODate | null {
  if (m < 1 || m > 12 || d < 1 || y < 1900 || y > 2200 || d > daysInMonth(y, m)) return null;
  const iso = makeDate(y, m, d);
  return isValidDate(iso) ? iso : null;
}

/** Suggests a date format from sample values: if any first part is > 12 it must be day-first. */
export function detectDateFormat(samples: readonly string[]): DateFormat {
  let dayFirst = 0;
  let monthFirst = 0;
  let iso = 0;
  for (const s of samples) {
    const t = s.trim();
    if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(t)) iso++;
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(t);
    if (m) {
      if (Number(m[1]) > 12) dayFirst++;
      if (Number(m[2]) > 12) monthFirst++;
    }
  }
  if (iso > 0 && dayFirst === 0 && monthFirst === 0) return 'YYYY-MM-DD';
  if (monthFirst > 0 && dayFirst === 0) return 'MM/DD/YYYY';
  return 'DD/MM/YYYY'; // Indian default
}

function parseType(raw: string): TransactionType | 'debit' | 'credit' | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;
  for (const type of TRANSACTION_TYPES) if (t === type || t === TYPE_LABELS[type].toLowerCase()) return type;
  if (/^(dr|debit|debited|withdrawal|paid|spent|out)$/.test(t)) return 'debit';
  if (/^(cr|credit|credited|deposit|received|in)$/.test(t)) return 'credit';
  if (/refund/.test(t)) return 'refund';
  if (/transfer|self/.test(t)) return 'transfer';
  return null;
}

export function parsePaymentMethod(raw: string): PaymentMethod | null {
  const t = raw.trim().toLowerCase();
  if (!t) return null;
  if ((PAYMENT_METHODS as readonly string[]).includes(t)) return t as PaymentMethod;
  if (/upi|gpay|google pay|phonepe|paytm|bhim/.test(t)) return 'upi';
  if (/cash/.test(t)) return 'cash';
  if (/credit/.test(t)) return 'credit_card';
  if (/debit|atm/.test(t)) return 'debit_card';
  if (/bank|neft|imps|rtgs|transfer|net ?banking/.test(t)) return 'bank_transfer';
  return null;
}

export type RowStatus = 'valid' | 'error' | 'duplicate-existing' | 'duplicate-file';

export interface PreviewRow {
  /** 1-based line number in the file, for error messages. */
  line: number;
  status: RowStatus;
  errors: string[];
  warnings: string[];
  transaction: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'> | null;
  raw: string[];
}

export interface ImportPreview {
  rows: PreviewRow[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
}

export const MAX_IMPORT_ROWS = 20000;

export function buildImportPreview(
  rows: readonly string[][],
  mapping: ColumnMapping,
  options: ImportOptions,
  existing: readonly Transaction[],
  customCategories: readonly Category[],
): ImportPreview {
  const dataRows = options.hasHeader ? rows.slice(1) : rows;
  const firstLine = options.hasHeader ? 2 : 1;
  const categoryMap = buildCategoryMap(customCategories);
  const out: PreviewRow[] = [];
  const accepted: Array<Pick<Transaction, 'type' | 'amount' | 'date' | 'description'>> = [];
  const cell = (r: readonly string[], i: number | null) => (i === null ? '' : (r[i] ?? '').trim());

  dataRows.slice(0, MAX_IMPORT_ROWS).forEach((r, index) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const line = firstLine + index;

    const date = mapping.date === null ? null : parseDateValue(cell(r, mapping.date), options.dateFormat);
    if (mapping.date === null) errors.push('No date column is mapped.');
    else if (!date) errors.push(`"${cell(r, mapping.date) || '(empty)'}" is not a valid date for ${options.dateFormat}.`);

    let amount: Paise | null = null;
    let direction: 'out' | 'in' | null = null;
    if (options.amountMode === 'debit-credit') {
      const d = cell(r, mapping.debit);
      const c = cell(r, mapping.credit);
      const dp = d ? parseAmount(d) : null;
      const cp = c ? parseAmount(c) : null;
      if (mapping.debit === null && mapping.credit === null) errors.push('Map the debit and credit columns.');
      else if (d && !dp) errors.push(`"${d}" is not a valid amount.`);
      else if (c && !cp) errors.push(`"${c}" is not a valid amount.`);
      else if (dp && dp.paise > 0 && cp && cp.paise > 0) errors.push('Row has both a debit and a credit amount.');
      else if (dp && dp.paise > 0) {
        amount = dp.paise;
        direction = 'out';
      } else if (cp && cp.paise > 0) {
        amount = cp.paise;
        direction = 'in';
      } else errors.push('Amount is missing or zero.');
    } else {
      const a = cell(r, mapping.amount);
      const ap = a ? parseAmount(a) : null;
      if (mapping.amount === null) errors.push('No amount column is mapped.');
      else if (!a) errors.push('Amount is missing.');
      else if (!ap) errors.push(`"${a}" is not a valid amount.`);
      else if (ap.paise === 0) errors.push('Amount is zero.');
      else {
        amount = ap.paise;
        if (ap.negative) direction = 'out';
        else direction = options.positiveMeans === 'expense' ? 'out' : 'in';
      }
    }
    if (amount !== null && amount > MAX_AMOUNT) {
      errors.push('Amount is too large.');
      amount = null;
    }

    // Type: explicit column wins, otherwise from the amount direction.
    let type: TransactionType | null = null;
    const typeText = cell(r, mapping.type);
    if (typeText) {
      const parsed = parseType(typeText);
      if (parsed === null) errors.push(`Unknown type "${typeText}". Use expense, income, refund or transfer.`);
      else if (parsed === 'debit') type = 'expense';
      else if (parsed === 'credit') type = 'income';
      else type = parsed;
    } else if (direction) {
      type = direction === 'out' ? 'expense' : 'income';
    }

    let categoryId = '';
    if (type && type !== 'transfer') {
      const kind = type === 'income' ? 'income' : 'expense';
      const catText = cell(r, mapping.category);
      const matched = catText ? matchCategory(catText, customCategories, kind) : null;
      if (matched) categoryId = matched;
      else {
        categoryId = kind === 'income' ? options.defaultIncomeCategory : options.defaultExpenseCategory;
        if (catText) warnings.push(`Category "${catText}" not found; using ${findCategory(categoryMap, categoryId).name}.`);
      }
      const category = categoryMap.get(categoryId);
      if (!category || category.kind !== kind) errors.push('Choose a valid default category.');
    }

    const pmText = cell(r, mapping.paymentMethod);
    let paymentMethod = options.defaultPaymentMethod;
    if (pmText) {
      const pm = parsePaymentMethod(pmText);
      if (pm) paymentMethod = pm;
      else warnings.push(`Payment method "${pmText}" not recognised; using ${PAYMENT_METHOD_LABELS[paymentMethod]}.`);
    }

    let description = cell(r, mapping.description).replace(/\s+/g, ' ');
    if (description.length > MAX_TEXT) {
      description = description.slice(0, MAX_TEXT);
      warnings.push('Description was shortened.');
    }
    let notes = cell(r, mapping.notes);
    if (notes.length > MAX_NOTES) {
      notes = notes.slice(0, MAX_NOTES);
      warnings.push('Notes were shortened.');
    }
    if (type === 'transfer' && !description) description = 'Transfer';

    if (errors.length > 0 || !date || amount === null || !type) {
      out.push({ line, status: 'error', errors: errors.length ? errors : ['Row could not be read.'], warnings, transaction: null, raw: [...r] });
      return;
    }
    const transaction = { type, amount, categoryId, date, description, paymentMethod, notes };
    let status: RowStatus = 'valid';
    if (existing.some((t) => isLikelyDuplicate(transaction, t))) status = 'duplicate-existing';
    else if (accepted.some((t) => isLikelyDuplicate(transaction, t))) status = 'duplicate-file';
    accepted.push(transaction);
    out.push({ line, status, errors, warnings, transaction, raw: [...r] });
  });

  if (dataRows.length > MAX_IMPORT_ROWS) {
    out.push({
      line: firstLine + MAX_IMPORT_ROWS,
      status: 'error',
      errors: [`Only the first ${MAX_IMPORT_ROWS.toLocaleString('en-IN')} rows can be imported at once. Split the file and import the rest separately.`],
      warnings: [],
      transaction: null,
      raw: [],
    });
  }

  return {
    rows: out,
    validCount: out.filter((r) => r.status === 'valid').length,
    errorCount: out.filter((r) => r.status === 'error').length,
    duplicateCount: out.filter((r) => r.status === 'duplicate-existing' || r.status === 'duplicate-file').length,
  };
}

export function defaultImportOptions(rows: readonly string[][], mapping: ColumnMapping, lastPaymentMethod: PaymentMethod): ImportOptions {
  const samples = rows.slice(1, 50).map((r) => (mapping.date === null ? '' : (r[mapping.date] ?? '')));
  return {
    hasHeader: true,
    dateFormat: detectDateFormat(samples),
    amountMode: mapping.debit !== null && mapping.credit !== null ? 'debit-credit' : 'single',
    positiveMeans: 'expense',
    defaultExpenseCategory: 'other-expense',
    defaultIncomeCategory: 'other-income',
    defaultPaymentMethod: lastPaymentMethod,
  };
}
