import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateInvoiceTotal } from '../src/utils/order-money.js';

test('invoice total sums rounded line amounts', () => {
  const total = calculateInvoiceTotal([
    { quantity: '0.333', unitPrice: '0.05' },
    { quantity: '0.333', unitPrice: '0.05' },
  ]);
  assert.equal(total, '0.04');
});
