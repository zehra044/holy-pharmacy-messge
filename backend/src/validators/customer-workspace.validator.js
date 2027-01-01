import { Prisma } from '@prisma/client';
import { normalizePhone } from '../utils/phone.js';
import { MAX_BACKDATE_DAYS, MAX_PAYMENT_AMOUNT } from '../config/env.js';
import { isUuid } from '../utils/uuid.js';

const AMOUNT_PATTERN = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/;
const QUANTITY_PATTERN = /^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/;
const MAX_UNIT_PRICE = new Prisma.Decimal('9999999999.99');
const MAX_QUANTITY = new Prisma.Decimal('999999999.999');
const MAX_ITEMS = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

function validateUsernameAndPassword(body, errors) {
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const usernameKey = username.toLocaleLowerCase('en-US');
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,39}$/.test(username)) {
    errors.push('username must be 3 to 40 characters and use letters, numbers, dots, underscores or hyphens');
  }
  if (!password || password.length > 128) errors.push('Password is required');

  return { username, usernameKey, password };
}

export function validateCustomerWorkspaceLogin(body) {
  const errors = [];
  return { errors, value: validateUsernameAndPassword(body, errors) };
}

export function validateCustomerWorkspaceRegistration(body) {
  const errors = [];
  const credentials = validateUsernameAndPassword(body, errors);
  const customerName = typeof body?.customerName === 'string'
    ? body.customerName.trim().replace(/\s+/g, ' ')
    : '';
  const phone = normalizePhone(typeof body?.phone === 'string' ? body.phone : '');
  const password = credentials.password;
  const rawCurrency = body?.currency === undefined ? 'USD' : body.currency;
  const currency = typeof rawCurrency === 'string' ? rawCurrency.trim().toUpperCase() : '';

  if (!customerName || customerName.length > 120) {
    errors.push('customerName must be between 1 and 120 characters');
  }
  if (!phone) errors.push('A valid phone number is required');
  if (password.length < 8 || password.length > 128) {
    errors.push('password must be between 8 and 128 characters');
  }
  if (!/^[A-Z]{3}$/.test(currency)) {
    errors.push('currency must be a three-letter currency code');
  }

  return { errors, value: { ...credentials, customerName, phone, currency } };
}

export function validateCustomerWorkspaceInvoice(body) {
  const errors = [];
  const idempotencyKey = body?.idempotencyKey;
  if (!isUuid(idempotencyKey)) errors.push('idempotencyKey must be a UUID');

  const rawInvoiceNumber = typeof body?.invoiceNumber === 'string'
    ? body.invoiceNumber.trim().replace(/\s+/g, ' ').toUpperCase()
    : '';
  if (!rawInvoiceNumber) {
    errors.push('invoiceNumber is required');
  } else if (rawInvoiceNumber.length > 100) {
    errors.push('invoiceNumber must be 100 characters or fewer');
  }

  const notes = body?.notes === undefined || body?.notes === null
    ? null
    : typeof body.notes === 'string' ? body.notes.trim().replace(/\s+/g, ' ') : undefined;
  if (notes === undefined || (notes && notes.length > 1000)) {
    errors.push('notes must be 1000 characters or fewer');
  }

  const rawDate = typeof body?.collectionDate === 'string' ? body.collectionDate : '';
  const collectionDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? new Date(`${rawDate}T00:00:00.000Z`)
    : new Date(NaN);
  if (
    Number.isNaN(collectionDate.getTime()) ||
    collectionDate.toISOString().slice(0, 10) !== rawDate
  ) {
    errors.push('collectionDate must be a valid date in YYYY-MM-DD format');
  } else if (collectionDate.getTime() > Date.now() + 5 * 60 * 1000) {
    errors.push('collectionDate cannot be in the future');
  }

  const items = validateInvoiceItems(body?.items, errors);
  return {
    errors,
    value: {
      idempotencyKey,
      invoiceNumber: rawInvoiceNumber || null,
      notes: notes || null,
      collectionDate,
      items,
    },
  };
}

function validateInvoiceItems(rawItems, errors) {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > MAX_ITEMS) {
    errors.push(`items must contain between 1 and ${MAX_ITEMS} products`);
    return [];
  }

  return rawItems.map((item, index) => {
    const prefix = `items[${index}]`;
    const productName = typeof item?.productName === 'string'
      ? item.productName.trim().replace(/\s+/g, ' ')
      : '';
    if (!productName || productName.length > 120) {
      errors.push(`${prefix}.productName must be between 1 and 120 characters`);
    }

    const rawQuantity = typeof item?.quantity === 'string' || typeof item?.quantity === 'number'
      ? String(item.quantity).trim()
      : '';
    const quantity = QUANTITY_PATTERN.test(rawQuantity) ? new Prisma.Decimal(rawQuantity) : null;
    if (!quantity || quantity.lte(0) || quantity.gt(MAX_QUANTITY)) {
      errors.push(`${prefix}.quantity must be positive with at most 3 decimals`);
    }

    const rawPrice = typeof item?.unitPrice === 'string' || typeof item?.unitPrice === 'number'
      ? String(item.unitPrice).trim()
      : '';
    const unitPrice = AMOUNT_PATTERN.test(rawPrice) ? new Prisma.Decimal(rawPrice) : null;
    if (!unitPrice || unitPrice.lte(0) || unitPrice.gt(MAX_UNIT_PRICE)) {
      errors.push(`${prefix}.unitPrice must be positive with at most 2 decimals`);
    }

    const itemNotes = item?.notes === undefined || item?.notes === null
      ? null
      : typeof item.notes === 'string' ? item.notes.trim() : undefined;
    if (itemNotes === undefined || (itemNotes && itemNotes.length > 255)) {
      errors.push(`${prefix}.notes must be 255 characters or fewer`);
    }

    return {
      productName,
      quantity: quantity?.toFixed(3) ?? rawQuantity,
      unitPrice: unitPrice?.toFixed(2) ?? rawPrice,
      notes: itemNotes || null,
    };
  });
}

export function validateCustomerWorkspacePayment(body) {
  const errors = [];
  const idempotencyKey = body?.idempotencyKey;
  if (!isUuid(idempotencyKey)) errors.push('idempotencyKey must be a UUID');
  const invoiceId = body?.invoiceId;
  if (!isUuid(invoiceId)) errors.push('invoiceId must be a valid purchase id');
  const receiptNumber = typeof body?.receiptNumber === 'string' ? body.receiptNumber.trim() : '';
  if (!receiptNumber) errors.push('receiptNumber is required');
  else if (receiptNumber.length > 60) errors.push('receiptNumber must be 60 characters or fewer');

  const rawAmount = typeof body?.amount === 'string' || typeof body?.amount === 'number'
    ? String(body.amount).trim()
    : '';
  const amount = AMOUNT_PATTERN.test(rawAmount) ? new Prisma.Decimal(rawAmount) : null;
  if (!amount || amount.lte(0) || amount.gt(MAX_PAYMENT_AMOUNT)) {
    errors.push(`amount must be positive with at most 2 decimals and cannot exceed ${MAX_PAYMENT_AMOUNT}`);
  }

  let paymentDate = null;
  if (body?.paymentDate !== undefined && body?.paymentDate !== null) {
    const date = typeof body.paymentDate === 'string' ? new Date(body.paymentDate) : new Date(NaN);
    if (Number.isNaN(date.getTime())) errors.push('paymentDate must be a valid date');
    else if (date.getTime() > Date.now() + 5 * 60 * 1000) {
      errors.push('paymentDate cannot be in the future');
    } else if (date.getTime() < Date.now() - MAX_BACKDATE_DAYS * DAY_MS) {
      errors.push(`paymentDate cannot be more than ${MAX_BACKDATE_DAYS} days in the past`);
    } else {
      paymentDate = date;
    }
  }

  return {
    errors,
    value: { idempotencyKey, invoiceId, receiptNumber, amount: amount?.toFixed(2) ?? rawAmount, paymentDate },
  };
}
