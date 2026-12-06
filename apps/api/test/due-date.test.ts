import { describe, expect, it } from 'vitest';
import { dueDateFor } from '../src/services/copy';
import { renderTemplate } from '../src/services/email/templates';

describe('optional due dates', () => {
  it('invoices and proformas get a due date only from the client’s own payment terms', () => {
    expect(dueDateFor('invoice', '2026-12-06', null)).toBeNull();
    expect(dueDateFor('proforma', '2026-12-06', null)).toBeNull();
    expect(dueDateFor('invoice', '2026-12-06', 30)).toBe('2027-01-05');
    expect(dueDateFor('invoice', '2026-12-06', 0)).toBe('2026-12-06');
  });

  it('quotations are valid for 30 days; credit notes never have a due date', () => {
    expect(dueDateFor('quotation', '2026-12-06', null)).toBe('2027-01-05');
    expect(dueDateFor('quotation', '2026-12-06', 7)).toBe('2027-01-05');
    expect(dueDateFor('credit_note', '2026-12-06', 30)).toBeNull();
  });

  it('{{due_on}} disappears when there is no due date', () => {
    const body = 'Invoice INV-1 for €7,280.00{{due_on}}.';
    expect(renderTemplate(body, { due_on: '' })).toBe('Invoice INV-1 for €7,280.00.');
    expect(renderTemplate(body, { due_on: ', due on 05 Jan 2027' })).toBe(
      'Invoice INV-1 for €7,280.00, due on 05 Jan 2027.',
    );
  });
});
