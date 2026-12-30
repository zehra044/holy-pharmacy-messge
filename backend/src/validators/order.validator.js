import { Prisma } from '@prisma/client';
import { isUuid } from '../utils/uuid.js';

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;
const QUANTITY_PATTERN = /^\d+(\.\d{1,3})?$/;
const MAX_UNIT_PRICE = new Prisma.Decimal('9999999999.99');
const MAX_QUANTITY = new Prisma.Decimal('999999999.999');
const MAX_ORDER_ITEMS = 300;
const ORDER_TYPES = ['REQUEST', 'ALREADY_TAKEN'];
const ORDER_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'FULFILLED',
  'CONFIRMED',
  'REJECTED',
  'CANCELLED',
];

function validateItems(items, errors, requireConfirmedPrice = false, requireExpectedPrice = false) {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ORDER_ITEMS) {
    errors.push(`items must contain between 1 and ${MAX_ORDER_ITEMS} products`);
    return [];
  }

  const seen = new Set();
  return items.map((item, index) => {
    const prefix = `items[${index}]`;
    const value = {};

    if (requireConfirmedPrice) {
      if (!isUuid(item?.id) || seen.has(item.id)) {
        errors.push(`${prefix}.id must be a unique valid item id`);
      } else {
        seen.add(item.id);
        value.id = item.id;
      }
      const rawPrice = typeof item?.confirmedUnitPrice === 'string'
        || typeof item?.confirmedUnitPrice === 'number'
        ? String(item.confirmedUnitPrice).trim()
        : '';
      const unitPrice = AMOUNT_PATTERN.test(rawPrice) ? new Prisma.Decimal(rawPrice) : null;
      if (!unitPrice || unitPrice.lte(0) || unitPrice.gt(MAX_UNIT_PRICE)) {
        errors.push(`${prefix}.confirmedUnitPrice must be a positive amount with at most 2 decimals`);
      } else {
        value.confirmedUnitPrice = unitPrice.toFixed(2);
      }
      return value;
    }

    const productName = typeof item?.productName === 'string'
      ? item.productName.trim().replace(/\s+/g, ' ')
      : '';
    if (!productName || productName.length > 120) {
      errors.push(`${prefix}.productName must be between 1 and 120 characters`);
    } else {
      value.productName = productName;
    }

    const rawQuantity = typeof item?.quantity === 'string' || typeof item?.quantity === 'number'
      ? String(item.quantity).trim()
      : '';
    const quantity = QUANTITY_PATTERN.test(rawQuantity) ? new Prisma.Decimal(rawQuantity) : null;
    if (!quantity || quantity.lte(0) || quantity.gt(MAX_QUANTITY)) {
      errors.push(`${prefix}.quantity must be positive with at most 3 decimals`);
    } else {
      value.quantity = quantity.toFixed(3);
    }

    if (requireExpectedPrice && (item?.expectedUnitPrice === undefined || item.expectedUnitPrice === null || item.expectedUnitPrice === '')) {
      errors.push(`${prefix}.expectedUnitPrice is required for already-taken records`);
    } else if (item?.expectedUnitPrice !== undefined && item.expectedUnitPrice !== null && item.expectedUnitPrice !== '') {
      const rawPrice = typeof item.expectedUnitPrice === 'string' || typeof item.expectedUnitPrice === 'number'
        ? String(item.expectedUnitPrice).trim()
        : '';
      const unitPrice = AMOUNT_PATTERN.test(rawPrice) ? new Prisma.Decimal(rawPrice) : null;
      if (!unitPrice || unitPrice.lte(0) || unitPrice.gt(MAX_UNIT_PRICE)) {
        errors.push(`${prefix}.expectedUnitPrice must be positive with at most 2 decimals`);
      } else {
        value.expectedUnitPrice = unitPrice.toFixed(2);
      }
    }

    if (item?.notes !== undefined && item.notes !== null) {
      if (typeof item.notes !== 'string' || item.notes.trim().length > 255) {
        errors.push(`${prefix}.notes must be 255 characters or fewer`);
      } else {
        value.notes = item.notes.trim() || null;
      }
    }
    return value;
  });
}

export function validateCreateOrder(body) {
  const errors = [];
  const type = body?.type;
  const idempotencyKey = body?.idempotencyKey;
  const notes = body?.notes === undefined || body?.notes === null
    ? null
    : typeof body.notes === 'string' ? body.notes.trim().replace(/\s+/g, ' ') : undefined;
  if (type !== 'ALREADY_TAKEN') errors.push('Only supplier invoice records are accepted');
  if (!isUuid(idempotencyKey)) errors.push('idempotencyKey must be a UUID');
  if (notes === undefined || (notes && notes.length > 1000)) errors.push('notes must be 1000 characters or fewer');

  let collectionDate = null;
  let invoiceNumber = null;
  if (type === 'ALREADY_TAKEN') {
    const rawInvoiceNumber = typeof body?.invoiceNumber === 'string'
      ? body.invoiceNumber.trim().replace(/\s+/g, ' ').toUpperCase()
      : '';
    if (!rawInvoiceNumber || rawInvoiceNumber.length > 100) {
      errors.push('invoiceNumber is required and must be 100 characters or fewer');
    } else {
      invoiceNumber = rawInvoiceNumber;
    }

    const rawDate = typeof body?.collectionDate === 'string' ? body.collectionDate : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? new Date(`${rawDate}T00:00:00.000Z`)
      : new Date(NaN);
    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== rawDate
    ) errors.push('collectionDate is required and must be a valid date in YYYY-MM-DD format');
    else if (date.getTime() > Date.now() + 5 * 60 * 1000) errors.push('collectionDate cannot be in the future');
    else collectionDate = date;
  }

  const items = validateItems(body?.items, errors, false, type === 'ALREADY_TAKEN');
  return {
    errors,
    value: { type, idempotencyKey, notes: notes || null, collectionDate, invoiceNumber, items },
  };
}

export function validateOrderReview(body) {
  const errors = [];
  const action = body?.action;
  const reason = typeof body?.reason === 'string' ? body.reason.trim().replace(/\s+/g, ' ') : '';
  if (!['START_REVIEW', 'APPROVE', 'REJECT'].includes(action)) {
    errors.push('action must be START_REVIEW, APPROVE or REJECT');
  }
  if (action === 'REJECT' && (reason.length < 5 || reason.length > 255)) {
    errors.push('reason is required and must be between 5 and 255 characters when rejecting');
  }
  const items = action === 'APPROVE' ? validateItems(body?.items, errors, true) : [];
  return { errors, value: { action, reason: reason || null, items } };
}

export function validateOrderPrices(body, requireOnCredit = false) {
  const errors = [];
  const items = validateItems(body?.items, errors, true);
  let onCredit;
  if (requireOnCredit) {
    if (typeof body?.onCredit !== 'boolean') errors.push('onCredit must be true or false');
    else onCredit = body.onCredit;
  }
  return { errors, value: { items, onCredit } };
}

export function validateOrderListQuery(query) {
  const errors = [];
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) errors.push('page must be a whole number, 1 or higher');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) errors.push('limit must be between 1 and 100');
  if (query.type !== undefined && !ORDER_TYPES.includes(query.type)) errors.push('type is invalid');
  if (query.status !== undefined && !ORDER_STATUSES.includes(query.status)) errors.push('status is invalid');
  return { errors, value: { page, limit, type: query.type, status: query.status } };
}
