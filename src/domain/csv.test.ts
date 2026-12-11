import { describe, expect, it } from 'vitest';
import { rs, tx } from '../test/factories';
import {
  buildImportPreview,
  defaultImportOptions,
  detectDateFormat,
  guessMapping,
  parseCsv,
  parseDateValue,
  toCsv,
  transactionsToCsv,
  type ImportOptions,
} from './csv';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, commas, CRLF, BOM and blank lines', () => {
    const text = '﻿Date,Description,Amount\r\n2026-12-01,"Swiggy, dinner",250\r\n\r\n2026-12-02,"He said ""hi""",10\n';
    expect(parseCsv(text)).toEqual([
      ['Date', 'Description', 'Amount'],
      ['2026-12-01', 'Swiggy, dinner', '250'],
      ['2026-12-02', 'He said "hi"', '10'],
    ]);
  });
  it('handles multi-line quoted fields and semicolons', () => {
    expect(parseCsv('a;b\n"line1\nline2";2')).toEqual([['a', 'b'], ['line1\nline2', '2']]);
  });
});

describe('toCsv', () => {
  it('quotes when needed and neutralises spreadsheet formulas', () => {
    expect(toCsv([['a,b', 'x"y', '=SUM(A1)', '-250.00', 'ok']])).toBe('"a,b","x""y",\'=SUM(A1),-250.00,ok\r\n');
  });
});

describe('parseDateValue', () => {
  it.each([
    ['11/12/2026', 'DD/MM/YYYY', '2026-12-11'],
    ['11-12-26', 'DD/MM/YYYY', '2026-12-11'],
    ['12/11/2026', 'MM/DD/YYYY', '2026-12-11'],
    ['2026-12-11', 'DD/MM/YYYY', '2026-12-11'],
    ['2026/12/11 14:30:00', 'DD/MM/YYYY', '2026-12-11'],
    ['11-Dec-2026', 'MM/DD/YYYY', '2026-12-11'],
    ['11 Dec 2026', 'DD/MM/YYYY', '2026-12-11'],
    ['Dec 11, 2026', 'DD/MM/YYYY', '2026-12-11'],
    ['2026-12-11T23:59:00+05:30', 'DD/MM/YYYY', '2026-12-11'],
  ] as const)('parses %s as %s', (raw, format, expected) => {
    expect(parseDateValue(raw, format)).toBe(expected);
  });
  it.each(['31/02/2026', '2026-13-01', 'yesterday', '', '32/01/2026'])('rejects %s', (raw) => {
    expect(parseDateValue(raw, 'DD/MM/YYYY')).toBeNull();
  });
});

describe('detectDateFormat', () => {
  it('defaults to day-first and spots month-first or ISO files', () => {
    expect(detectDateFormat(['01/02/2026', '25/02/2026'])).toBe('DD/MM/YYYY');
    expect(detectDateFormat(['02/25/2026'])).toBe('MM/DD/YYYY');
    expect(detectDateFormat(['2026-02-25'])).toBe('YYYY-MM-DD');
    expect(detectDateFormat(['01/02/2026'])).toBe('DD/MM/YYYY');
  });
});

describe('guessMapping', () => {
  it('maps a simple export', () => {
    expect(guessMapping(['Date', 'Type', 'Amount', 'Category', 'Description', 'Payment method', 'Notes'])).toEqual({
      date: 0, type: 1, amount: 2, category: 3, description: 4, paymentMethod: 5, notes: 6, debit: null, credit: null,
    });
  });
  it('maps a bank statement with debit and credit columns', () => {
    const m = guessMapping(['Txn Date', 'Narration', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance']);
    expect(m).toMatchObject({ date: 0, description: 1, debit: 2, credit: 3, amount: null });
  });
});

const options = (patch: Partial<ImportOptions> = {}): ImportOptions => ({
  hasHeader: true,
  dateFormat: 'DD/MM/YYYY',
  amountMode: 'single',
  positiveMeans: 'expense',
  defaultExpenseCategory: 'other-expense',
  defaultIncomeCategory: 'other-income',
  defaultPaymentMethod: 'upi',
  ...patch,
});

describe('buildImportPreview', () => {
  const rows = parseCsv(
    [
      'Date,Description,Amount,Category,Mode',
      '01/12/2026,Swiggy,250,Food delivery,GPay',
      '02/12/2026,Refund from Myntra,-499,,',
      '31/02/2026,Bad date,100,,',
      '03/12/2026,Bad amount,abc,,',
      '04/12/2026,Metro,60,Transport,cash',
      '04/12/2026,Metro,60,Transport,cash',
      '05/12/2026,Existing,99,,',
      '06/12/2026,Odd category,10,Spaceships,',
    ].join('\n'),
  );
  const mapping = guessMapping(rows[0]!);
  const existing = [tx({ amount: rs(99), date: '2026-12-05', description: 'Existing' })];
  const preview = buildImportPreview(rows, mapping, options(), existing, []);

  it('validates each row and gives clear errors', () => {
    expect(preview.rows).toHaveLength(8);
    expect(preview.rows[2]).toMatchObject({ line: 4, status: 'error' });
    expect(preview.rows[2]!.errors[0]).toMatch(/not a valid date/);
    expect(preview.rows[3]!.errors[0]).toMatch(/"abc" is not a valid amount/);
    expect(preview.errorCount).toBe(2);
  });

  it('maps categories, payment methods and signs', () => {
    expect(preview.rows[0]!.transaction).toMatchObject({ type: 'expense', amount: rs(250), categoryId: 'food-delivery', paymentMethod: 'upi', date: '2026-12-01' });
    expect(preview.rows[1]!.transaction?.amount).toBe(rs(499));
    expect(preview.rows[4]!.transaction?.paymentMethod).toBe('cash');
    expect(preview.rows[7]!.transaction?.categoryId).toBe('other-expense');
    expect(preview.rows[7]!.warnings[0]).toMatch(/Spaceships/);
  });

  it('detects duplicates within the file and against existing data', () => {
    expect(preview.rows[5]!.status).toBe('duplicate-file');
    expect(preview.rows[6]!.status).toBe('duplicate-existing');
    expect(preview.duplicateCount).toBe(2);
    expect(preview.validCount).toBe(4);
  });

  it('treats negative amounts as money out when positive means income', () => {
    const p = buildImportPreview(rows, mapping, options({ positiveMeans: 'income' }), [], []);
    expect(p.rows[0]!.transaction?.type).toBe('income');
    expect(p.rows[0]!.transaction?.categoryId).toBe('other-income');
    expect(p.rows[1]!.transaction?.type).toBe('expense');
  });

  it('supports debit and credit columns', () => {
    const bank = parseCsv('Date,Narration,Debit,Credit\n01/12/2026,UPI-ZOMATO,"1,250.00",\n02/12/2026,Allowance,,5000\n03/12/2026,Both,1,1');
    const m = guessMapping(bank[0]!);
    const p = buildImportPreview(bank, m, options({ amountMode: 'debit-credit' }), [], []);
    expect(p.rows[0]!.transaction).toMatchObject({ type: 'expense', amount: rs(1250) });
    expect(p.rows[1]!.transaction).toMatchObject({ type: 'income', amount: rs(5000) });
    expect(p.rows[2]!.status).toBe('error');
  });

  it('suggests sensible default options', () => {
    const o = defaultImportOptions(rows, mapping, 'cash');
    expect(o).toMatchObject({ dateFormat: 'DD/MM/YYYY', amountMode: 'single', defaultPaymentMethod: 'cash' });
  });
});

describe('export and re-import round trip', () => {
  it('re-imports exported transactions exactly', () => {
    const original = [
      tx({ amount: rs(250.5), date: '2026-12-01', description: 'Swiggy, "late" dinner', categoryId: 'food-delivery', notes: 'with friends' }),
      tx({ type: 'income', amount: rs(20000), date: '2026-12-02', categoryId: 'allowance', paymentMethod: 'bank_transfer' }),
      tx({ type: 'refund', amount: rs(499), date: '2026-12-03', categoryId: 'shopping', paymentMethod: 'credit_card' }),
      tx({ type: 'transfer', amount: rs(1000), date: '2026-12-04', description: 'To savings', paymentMethod: 'bank_transfer' }),
    ];
    const csv = transactionsToCsv(original, []);
    const rows = parseCsv(csv);
    const preview = buildImportPreview(rows, guessMapping(rows[0]!), options({ dateFormat: 'YYYY-MM-DD' }), [], []);
    expect(preview.errorCount).toBe(0);
    const imported = preview.rows.map((r) => r.transaction);
    expect(imported).toEqual(
      original.map((t) => ({
        type: t.type,
        amount: t.amount,
        categoryId: t.categoryId,
        date: t.date,
        description: t.description,
        paymentMethod: t.paymentMethod,
        notes: t.notes,
      })),
    );
    // Importing the same file again finds every row as a duplicate.
    const again = buildImportPreview(rows, guessMapping(rows[0]!), options({ dateFormat: 'YYYY-MM-DD' }), original, []);
    expect(again.duplicateCount).toBe(4);
  });
});
