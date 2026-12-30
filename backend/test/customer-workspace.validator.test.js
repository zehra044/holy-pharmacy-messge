import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateCustomerWorkspaceInvoice,
  validateCustomerWorkspaceLogin,
  validateCustomerWorkspacePayment,
  validateCustomerWorkspaceRegistration,
} from '../src/validators/customer-workspace.validator.js';

const UUID = '743410f9-d75c-4f36-a860-aee5a4b37298';

test('customer registration normalizes username, customer name and phone without a workspace name', () => {
  const result = validateCustomerWorkspaceRegistration({
    username: '  Amina.Ali  ',
    customerName: '  Amina  Ali ',
    phone: '061 234 5678',
    password: 'secure-password',
  });

  assert.deepEqual(result.errors, []);
  assert.equal(result.value.username, 'Amina.Ali');
  assert.equal(result.value.usernameKey, 'amina.ali');
  assert.equal(result.value.customerName, 'Amina Ali');
  assert.equal(result.value.phone, '+252612345678');
  assert.equal(result.value.currency, 'USD');
});

test('customer workspace login requires only username and password', () => {
  const result = validateCustomerWorkspaceLogin({ username: 'Amina.Ali', password: 'secret' });
  assert.deepEqual(result.errors, []);
  assert.equal(result.value.usernameKey, 'amina.ali');
  assert.ok(validateCustomerWorkspaceLogin({
    businessName: 'Staff company',
    phone: '0612345678',
    password: 'secret',
  }).errors.length > 0);
});

test('customer workspace invoices accept up to 300 products', () => {
  const items = Array.from({ length: 300 }, (_, index) => ({
    productName: `Product ${index + 1}`,
    quantity: '1',
    unitPrice: '2.50',
  }));
  const invoice = {
    idempotencyKey: UUID,
    invoiceNumber: ' inv  300 ',
    collectionDate: new Date().toISOString().slice(0, 10),
    items,
  };

  const result = validateCustomerWorkspaceInvoice(invoice);
  assert.deepEqual(result.errors, []);
  assert.equal(result.value.invoiceNumber, 'INV 300');
  assert.equal(result.value.items.length, 300);
  assert.equal(result.value.items[0].unitPrice, '2.50');
  const purchaseWithoutInvoiceNumber = validateCustomerWorkspaceInvoice({ ...invoice, invoiceNumber: undefined });
  assert.deepEqual(purchaseWithoutInvoiceNumber.errors, []);
  assert.equal(purchaseWithoutInvoiceNumber.value.invoiceNumber, null);
  assert.ok(validateCustomerWorkspaceInvoice({ ...invoice, items: [...items, items[0]] })
    .errors.includes('items must contain between 1 and 300 products'));
});

test('customer workspace payment rejects dates outside the allowed backdate window', () => {
  const result = validateCustomerWorkspacePayment({
    idempotencyKey: UUID,
    invoiceId: UUID,
    amount: '25.50',
    paymentDate: '2000-01-01',
  });

  assert.ok(result.errors.some((error) => error.includes('paymentDate cannot be more than')));
});

test('customer payments require a valid purchase id', () => {
  const result = validateCustomerWorkspacePayment({
    idempotencyKey: UUID,
    receiptNumber: ' R-100 ',
    amount: '25.50',
  });
  assert.ok(result.errors.includes('invoiceId must be a valid purchase id'));
  assert.equal(result.value.receiptNumber, 'R-100');
});

test('customer payments require a bounded receipt number', () => {
  const result = validateCustomerWorkspacePayment({
    idempotencyKey: UUID,
    invoiceId: UUID,
    receiptNumber: ' '.repeat(61),
    amount: '25.50',
  });
  assert.ok(result.errors.includes('receiptNumber is required'));
  assert.ok(validateCustomerWorkspacePayment({
    idempotencyKey: UUID,
    invoiceId: UUID,
    receiptNumber: 'R'.repeat(61),
    amount: '25.50',
  }).errors.includes('receiptNumber must be 60 characters or fewer'));
});

