import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCreateCustomerPayment } from '../src/validators/payment.validator.js';

test('customer payment validation limits customer payments to cash', () => {
  const paymentDate = new Date().toISOString().slice(0, 10);
  const result = validateCreateCustomerPayment({
    amount: '25.50',
    idempotencyKey: '8e03978e-40d5-43e8-bc93-6894a57f9324',
    method: 'BANK_TRANSFER',
    paymentDate,
  });

  assert.deepEqual(result.errors, []);
  assert.equal(result.value.method, 'CASH');
  assert.equal(result.value.amount, '25.50');
  assert.equal(result.value.paymentDate.toISOString(), `${paymentDate}T00:00:00.000Z`);
});

test('customer payment validation rejects nonpositive amounts', () => {
  const result = validateCreateCustomerPayment({
    amount: '0',
    idempotencyKey: '8e03978e-40d5-43e8-bc93-6894a57f9324',
  });

  assert.ok(result.errors.includes('amount must be greater than zero'));
});
