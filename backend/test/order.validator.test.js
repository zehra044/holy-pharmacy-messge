import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCreateOrder,
  validateOrderPrices,
  validateOrderReview,
  validateOrderListQuery,
} from '../src/validators/order.validator.js';
import {
  validateCreateCustomerAccount,
  validateCustomerLogin,
} from '../src/validators/customer-account.validator.js';

const UUID = '743410f9-d75c-4f36-a860-aee5a4b37298';

test('accepts a product request with normalized decimal input', () => {
  const result = validateCreateOrder({
    type: 'REQUEST',
    idempotencyKey: UUID,
    notes: '  please   prepare ',
    items: [{ productName: '  Vitamin   C ', quantity: '2', expectedUnitPrice: '3.5' }],
  });

  assert.deepEqual(result.errors, []);
  assert.equal(result.value.notes, 'please prepare');
  assert.equal(result.value.items[0].productName, 'Vitamin C');
  assert.equal(result.value.items[0].quantity, '2.000');
  assert.equal(result.value.items[0].expectedUnitPrice, '3.50');
  assert.deepEqual(validateCreateOrder({
    type: 'REQUEST',
    idempotencyKey: UUID,
    items: [{ productName: 'Vitamin C', quantity: '1' }],
  }).errors, []);
});

test('requires collection date and positive quantities for already-taken records', () => {
  const result = validateCreateOrder({
    type: 'ALREADY_TAKEN',
    idempotencyKey: UUID,
    invoiceNumber: '   ',
    items: [{ productName: 'Medicine', quantity: '0' }],
  });

  assert.ok(result.errors.some((error) => error.includes('collectionDate')));
  assert.ok(result.errors.some((error) => error.includes('invoiceNumber')));
  assert.ok(result.errors.some((error) => error.includes('quantity')));
  assert.ok(result.errors.some((error) => error.includes('expectedUnitPrice is required')));
  const validTakenRecord = validateCreateOrder({
    type: 'ALREADY_TAKEN',
    idempotencyKey: UUID,
    collectionDate: '2026-12-25',
    invoiceNumber: ' inv  1042 ',
    items: [{ productName: 'Medicine', quantity: '2', expectedUnitPrice: '4.5' }],
  });
  assert.deepEqual(validTakenRecord.errors, []);
  assert.equal(validTakenRecord.value.items[0].expectedUnitPrice, '4.50');
  assert.equal(validTakenRecord.value.invoiceNumber, 'INV 1042');
  assert.ok(validateCreateOrder({
    type: 'ALREADY_TAKEN',
    idempotencyKey: UUID,
    collectionDate: '2026-02-30',
    invoiceNumber: 'INV-1',
    items: [{ productName: 'Medicine', quantity: '1' }],
  }).errors.some((error) => error.includes('collectionDate')));
});

test('requires one unique confirmed price per submitted order item', () => {
  const result = validateOrderPrices({
    items: [
      { id: UUID, confirmedUnitPrice: '4.25' },
      { id: UUID, confirmedUnitPrice: '4.25' },
    ],
    onCredit: 'yes',
  }, true);

  assert.ok(result.errors.some((error) => error.includes('unique valid item id')));
  assert.ok(result.errors.some((error) => error.includes('onCredit')));
});

test('requires a rejection reason and only supported review actions', () => {
  assert.ok(validateOrderReview({ action: 'REJECT', reason: 'bad' }).errors.length > 0);
  assert.ok(validateOrderReview({ action: 'DELETE' }).errors.length > 0);
  assert.deepEqual(validateOrderReview({ action: 'REJECT', reason: 'Wrong product' }).errors, []);
  assert.ok(validateOrderReview({ action: 'APPROVE' }).errors.length > 0);
  assert.deepEqual(validateOrderReview({
    action: 'APPROVE',
    items: [{ id: UUID, confirmedUnitPrice: '4.25' }],
  }).errors, []);
});

test('validates order filters and page bounds', () => {
  assert.deepEqual(
    validateOrderListQuery({ type: 'REQUEST', status: 'APPROVED', page: '2', limit: '20' }).errors,
    []
  );
  assert.ok(validateOrderListQuery({ status: 'UNKNOWN', page: '0' }).errors.length > 0);
});

test('customer login requires business context and normalizes the registered phone', () => {
  const result = validateCustomerLogin({
    businessId: UUID,
    phone: '061 234 5678',
    password: 'secure-pass',
  });
  assert.deepEqual(result.errors, []);
  assert.match(result.value.phone, /^\+/);

  const namedBusiness = validateCustomerLogin({
    businessName: '  Holy   Pharmacy ',
    phone: '0612345678',
    password: 'secure-pass',
  });
  assert.deepEqual(namedBusiness.errors, []);
  assert.equal(namedBusiness.value.businessName, 'Holy Pharmacy');
  assert.equal(namedBusiness.value.businessId, undefined);

  assert.ok(validateCustomerLogin({
    businessName: 'Holy Pharmacy',
    businessId: UUID,
    phone: '0612345678',
    password: 'secure-pass',
  }).errors.length > 0);
  assert.ok(validateCustomerLogin({ phone: '0612345678', password: 'x' }).errors.length > 0);
});

test('customer account setup requires a valid customer id and a strong-enough password length', () => {
  assert.deepEqual(
    validateCreateCustomerAccount({ customerId: UUID, password: 'temporary-123' }).errors,
    []
  );
  assert.ok(validateCreateCustomerAccount({ customerId: UUID, password: 'short' }).errors.length > 0);
});
