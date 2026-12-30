import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import { createCreditEntryInTransaction } from './credit.service.js';
import { validateCreateCredit } from '../validators/credit.validator.js';
import { calculateInvoiceTotal } from '../utils/order-money.js';

const orderInclude = {
  business: { select: { name: true, currency: true } },
  customer: { select: { id: true, name: true, phone: true } },
  reviewedBy: { select: { id: true, fullName: true } },
  items: { orderBy: { createdAt: 'asc' } },
  financialLink: {
    select: {
      creditEntry: { select: { id: true, status: true, amount: true } },
    },
  },
};

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function serialize(order) {
  const items = order.items.map((item) => ({
    ...item,
    quantity: item.quantity.toFixed(3),
    expectedUnitPrice: item.expectedUnitPrice?.toFixed(2) ?? null,
    confirmedUnitPrice: item.confirmedUnitPrice?.toFixed(2) ?? null,
  }));
  const pricedItems = items.filter((item) => item.confirmedUnitPrice !== null);
  const total = pricedItems.length === items.length
    ? order.invoiceNumber
      ? new Prisma.Decimal(calculateInvoiceTotal(items.map((item) => ({
        quantity: item.quantity,
        unitPrice: item.confirmedUnitPrice,
      }))))
      : items.reduce(
        (sum, item) => sum.plus(new Prisma.Decimal(item.quantity).mul(item.confirmedUnitPrice)),
        new Prisma.Decimal(0)
      )
    : null;

  return {
    ...order,
    items,
    totalAmount: total?.toFixed(2) ?? null,
    creditEntry: order.financialLink?.creditEntry
      ? {
        ...order.financialLink.creditEntry,
        amount: order.financialLink.creditEntry.amount.toFixed(2),
      }
      : null,
    financialLink: undefined,
  };
}

function toJsonState(order) {
  return {
    status: order.status,
    type: order.type,
    invoiceNumber: order.invoiceNumber,
    notes: order.notes,
    rejectionReason: order.rejectionReason,
    collectionDate: order.collectionDate,
    submittedAt: order.submittedAt,
    reviewedById: order.reviewedById,
    reviewedAt: order.reviewedAt,
    fulfilledAt: order.fulfilledAt,
    items: order.items.map((item) => ({
      id: item.id,
      productName: item.productName,
      quantity: item.quantity.toFixed(3),
      expectedUnitPrice: item.expectedUnitPrice?.toFixed(2) ?? null,
      confirmedUnitPrice: item.confirmedUnitPrice?.toFixed(2) ?? null,
    })),
    creditEntryId: order.financialLink?.creditEntry?.id ?? null,
  };
}

async function getOrderById(actor, id, customerOnly = false) {
  return prisma.customerOrder.findFirst({
    where: {
      id,
      businessId: actor.businessId,
      workspaceTransferredAt: null,
      ...(customerOnly && { customerId: actor.customerId }),
    },
    include: orderInclude,
  });
}

export async function createOrder(actor, input) {
  if (actor.accountType !== 'CUSTOMER') {
    throw httpError(403, 'Customer authentication is required to record supplier invoices');
  }
  if (input.type !== 'ALREADY_TAKEN') {
    throw httpError(403, 'Customer product requests are no longer available');
  }

  const existing = await prisma.customerOrder.findFirst({
    where: { businessId: actor.businessId, idempotencyKey: input.idempotencyKey },
    include: orderInclude,
  });
  if (existing) {
    if (!sameSubmission(existing, actor, input)) {
      throw httpError(409, 'This idempotency key was already used for a different order');
    }
    return { order: serialize(existing), alreadyRecorded: true };
  }

  try {
    const order = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: actor.customerId, businessId: actor.businessId, isActive: true },
        select: { id: true },
      });
      if (!customer) throw httpError(403, 'Customer account is inactive');

      const customerInvoice = input.type === 'ALREADY_TAKEN';
      const now = new Date();
      const total = customerInvoice
        ? calculateInvoiceTotal(input.items.map((item) => ({
          quantity: item.quantity,
          unitPrice: item.expectedUnitPrice,
        })))
        : null;
      const created = await tx.customerOrder.create({
        data: {
          businessId: actor.businessId,
          customerId: actor.customerId,
          idempotencyKey: input.idempotencyKey,
          type: input.type,
          invoiceNumber: input.invoiceNumber,
          notes: input.notes,
          collectionDate: input.collectionDate,
          status: customerInvoice ? 'CONFIRMED' : 'SUBMITTED',
          ...(customerInvoice && { fulfilledAt: now }),
          items: {
            create: input.items.map((item) => ({
              ...item,
              ...(customerInvoice && { confirmedUnitPrice: item.expectedUnitPrice }),
            })),
          },
        },
        include: orderInclude,
      });

      const creditEntry = customerInvoice
        ? await postOrderCredit(tx, actor, created, total, {
          idempotencyKey: input.idempotencyKey,
          description: `Customer invoice ${input.invoiceNumber}`,
        })
        : null;
      const recordedOrder = customerInvoice
        ? await tx.customerOrder.findUnique({ where: { id: created.id }, include: orderInclude })
        : created;
      await tx.auditLog.create({
        data: {
          businessId: actor.businessId,
          ...(actor.accountType === 'CUSTOMER'
            ? { customerAccountId: actor.id, actorType: 'CUSTOMER' }
            : { userId: actor.id }),
          action: customerInvoice ? 'CUSTOMER_INVOICE_RECORDED' : 'CUSTOMER_ORDER_SUBMITTED',
          entityType: 'CustomerOrder',
          entityId: created.id,
          after: {
            ...toJsonState(recordedOrder),
            customerId: actor.customerId,
            ...(customerInvoice && { total, creditEntryId: creditEntry.id }),
          },
        },
      });
      return recordedOrder;
    });
    return { order: serialize(order), alreadyRecorded: false };
  } catch (error) {
    if (error.code === 'P2002') {
      const winner = await getOrderByIdempotencyKey(actor.businessId, input.idempotencyKey);
      if (winner && sameSubmission(winner, actor, input)) {
        return { order: serialize(winner), alreadyRecorded: true };
      }
      if (input.invoiceNumber) {
        const duplicateInvoice = await prisma.customerOrder.findFirst({
          where: { businessId: actor.businessId, invoiceNumber: input.invoiceNumber },
          select: { id: true },
        });
        if (duplicateInvoice) throw httpError(409, 'This invoice number has already been recorded');
      }
      throw httpError(409, 'This idempotency key was already used for a different order');
    }
    throw error;
  }
}

function sameSubmission(order, actor, input) {
  if (
    order.customerId !== actor.customerId
    || order.type !== input.type
    || (order.invoiceNumber ?? null) !== (input.invoiceNumber ?? null)
    || (order.notes ?? null) !== (input.notes ?? null)
    || (order.collectionDate?.getTime() ?? null) !== (input.collectionDate?.getTime() ?? null)
    || order.items.length !== input.items.length
  ) {
    return false;
  }

  const unmatchedItems = [...order.items];
  return input.items.every((submitted) => {
    const index = unmatchedItems.findIndex((item) => {
      const expectedPriceMatches = item.expectedUnitPrice === null
        ? submitted.expectedUnitPrice == null
        : submitted.expectedUnitPrice != null
          && item.expectedUnitPrice.equals(submitted.expectedUnitPrice);
      return item.productName === submitted.productName
        && item.quantity.equals(submitted.quantity)
        && expectedPriceMatches
        && (item.notes ?? null) === (submitted.notes ?? null);
    });
    if (index === -1) return false;
    unmatchedItems.splice(index, 1);
    return true;
  });
}

async function getOrderByIdempotencyKey(businessId, idempotencyKey) {
  return prisma.customerOrder.findFirst({
    where: { businessId, idempotencyKey },
    include: orderInclude,
  });
}

export async function listOrders(actor, { page, limit, type, status }) {
  const where = {
    businessId: actor.businessId,
    workspaceTransferredAt: null,
    ...(actor.type === 'CUSTOMER' && { customerId: actor.customerId }),
    ...(type && { type }),
    ...(status && { status }),
  };
  const [total, orders] = await Promise.all([
    prisma.customerOrder.count({ where }),
    prisma.customerOrder.findMany({
      where,
      include: orderInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  return { orders: orders.map(serialize), page, limit, total };
}

export async function getOrder(actor, id) {
  const order = await getOrderById(actor, id, actor.type === 'CUSTOMER');
  if (!order) throw httpError(404, 'Order not found');
  return { order: serialize(order) };
}

export async function cancelOrder(actor, id) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.customerOrder.findFirst({
      where: {
        id,
        businessId: actor.businessId,
        customerId: actor.customerId,
        workspaceTransferredAt: null,
      },
      include: orderInclude,
    });
    if (!existing) throw httpError(404, 'Order not found');
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(existing.status)) {
      throw httpError(409, 'Only submitted or under-review orders can be cancelled');
    }
    const result = await tx.customerOrder.updateMany({
      where: {
        id,
        businessId: actor.businessId,
        customerId: actor.customerId,
        status: existing.status,
        workspaceTransferredAt: null,
      },
      data: { status: 'CANCELLED' },
    });
    if (result.count === 0) throw httpError(409, 'The order status changed. Reload and try again.');

    const updatedOrder = await tx.customerOrder.findUnique({ where: { id }, include: orderInclude });
    await tx.auditLog.create({
      data: {
        businessId: actor.businessId,
        customerAccountId: actor.id,
        actorType: 'CUSTOMER',
        action: 'CUSTOMER_ORDER_CANCELLED',
        entityType: 'CustomerOrder',
        entityId: id,
        before: toJsonState(existing),
        after: toJsonState(updatedOrder),
      },
    });
    return { order: serialize(updatedOrder) };
  });
}

export async function reviewOrder(actor, id, { action, reason, items }) {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.customerOrder.findFirst({
      where: { id, businessId: actor.businessId, workspaceTransferredAt: null },
      include: orderInclude,
    });
    if (!existing) throw httpError(404, 'Order not found');

    let nextStatus;
    if (action === 'START_REVIEW' && existing.status === 'SUBMITTED') {
      nextStatus = 'UNDER_REVIEW';
    } else if (action === 'APPROVE' && existing.type === 'REQUEST' && existing.status === 'UNDER_REVIEW') {
      nextStatus = 'APPROVED';
    } else if (
      action === 'REJECT' &&
      ['SUBMITTED', 'UNDER_REVIEW'].includes(existing.status)
    ) {
      nextStatus = 'REJECTED';
    } else {
      throw httpError(409, `Cannot ${action.toLowerCase()} an order in ${existing.status} status`);
    }

    const confirmedTotal = action === 'APPROVE'
      ? await confirmPrices(tx, existing, items)
      : null;
    const now = new Date();
    const updated = await tx.customerOrder.updateMany({
      where: {
        id,
        businessId: actor.businessId,
        status: existing.status,
        workspaceTransferredAt: null,
      },
      data: {
        status: nextStatus,
        reviewedById: actor.id,
        reviewedAt: now,
        ...(action === 'REJECT' && { rejectionReason: reason }),
      },
    });
    if (updated.count === 0) throw httpError(409, 'The order status changed. Reload and try again.');

    const updatedOrder = await tx.customerOrder.findUnique({ where: { id }, include: orderInclude });
    await tx.auditLog.create({
      data: {
        businessId: actor.businessId,
        userId: actor.id,
        action: action === 'REJECT'
          ? 'CUSTOMER_ORDER_REJECTED'
          : action === 'APPROVE'
            ? 'CUSTOMER_ORDER_APPROVED'
            : 'CUSTOMER_ORDER_REVIEWED',
        entityType: 'CustomerOrder',
        entityId: id,
        before: toJsonState(existing),
        after: {
          ...toJsonState(updatedOrder),
          action,
          reason: reason ?? null,
          reviewedById: actor.id,
          ...(confirmedTotal !== null && { total: confirmedTotal }),
        },
      },
    });
    return updatedOrder;
  });
  return { order: serialize(result) };
}

async function confirmPrices(tx, order, updates) {
  const currentIds = new Set(order.items.map((item) => item.id));
  if (updates.length !== currentIds.size || updates.some((item) => !currentIds.has(item.id))) {
    throw httpError(400, 'Provide a confirmed price for every product in this order');
  }
  for (const item of updates) {
    await tx.customerOrderItem.update({
      where: { id: item.id },
      data: { confirmedUnitPrice: item.confirmedUnitPrice },
    });
  }
  return order.items.reduce((total, item) => {
    const price = updates.find((update) => update.id === item.id).confirmedUnitPrice;
    return total.plus(item.quantity.mul(price));
  }, new Prisma.Decimal(0)).toFixed(2);
}

async function postOrderCredit(tx, actor, order, total, options = {}) {
  const idempotencyKey = options.idempotencyKey ?? randomUUID();
  const description = options.description ?? `Customer order ${order.id} - collected on credit`;
  const validated = validateCreateCredit({
    customerId: order.customerId,
    amount: total,
    description,
    idempotencyKey,
  });
  if (validated.errors.length) throw httpError(400, validated.errors.join('; '));

  const entry = await createCreditEntryInTransaction(tx, actor, validated.value);
  await tx.orderFinancialLink.create({
    data: {
      businessId: order.businessId,
      orderId: order.id,
      creditEntryId: entry.id,
    },
  });
  await tx.auditLog.create({
    data: {
      businessId: actor.businessId,
      ...(actor.accountType === 'CUSTOMER'
        ? { customerAccountId: actor.id, actorType: 'CUSTOMER' }
        : { userId: actor.id }),
      action: actor.accountType === 'CUSTOMER'
        ? 'CUSTOMER_INVOICE_CREDIT_POSTED'
        : 'CUSTOMER_ORDER_CREDIT_POSTED',
      entityType: 'CustomerOrder',
      entityId: order.id,
      after: { creditEntryId: entry.id, amount: total },
    },
  });
  return entry;
}

export async function fulfillOrder(actor, id, { items, onCredit }) {
  const order = await prisma.$transaction(async (tx) => {
    const existing = await tx.customerOrder.findFirst({
      where: { id, businessId: actor.businessId, workspaceTransferredAt: null },
      include: orderInclude,
    });
    if (!existing) throw httpError(404, 'Order not found');
    if (existing.status === 'FULFILLED') return existing;
    if (existing.type !== 'REQUEST' || existing.status !== 'APPROVED') {
      throw httpError(409, 'Only approved product requests can be marked collected');
    }

    const total = await confirmPrices(tx, existing, items);
    const now = new Date();
    const changed = await tx.customerOrder.updateMany({
      where: {
        id,
        businessId: actor.businessId,
        status: 'APPROVED',
        workspaceTransferredAt: null,
      },
      data: { status: 'FULFILLED', fulfilledAt: now, reviewedById: actor.id, reviewedAt: now },
    });
    if (!changed.count) throw httpError(409, 'The order status changed. Reload and try again.');

    let creditEntry = null;
    if (onCredit) creditEntry = await postOrderCredit(tx, actor, existing, total);

    const updatedOrder = await tx.customerOrder.findUnique({ where: { id }, include: orderInclude });
    await tx.auditLog.create({
      data: {
        businessId: actor.businessId,
        userId: actor.id,
        action: 'CUSTOMER_ORDER_FULFILLED',
        entityType: 'CustomerOrder',
        entityId: id,
        before: toJsonState(existing),
        after: {
          ...toJsonState(updatedOrder),
          total,
          onCredit,
          creditEntryId: creditEntry?.id ?? null,
        },
      },
    });
    return updatedOrder;
  });
  return { order: serialize(order) };
}

export async function confirmTakenOrder(actor, id, { items }) {
  const order = await prisma.$transaction(async (tx) => {
    const existing = await tx.customerOrder.findFirst({
      where: { id, businessId: actor.businessId, workspaceTransferredAt: null },
      include: orderInclude,
    });
    if (!existing) throw httpError(404, 'Order not found');
    if (existing.status === 'CONFIRMED') return existing;
    if (existing.type !== 'ALREADY_TAKEN' || existing.status !== 'UNDER_REVIEW') {
      throw httpError(409, 'Only already-taken records under review can be confirmed');
    }

    const total = await confirmPrices(tx, existing, items);
    const now = new Date();
    const changed = await tx.customerOrder.updateMany({
      where: {
        id,
        businessId: actor.businessId,
        status: 'UNDER_REVIEW',
        workspaceTransferredAt: null,
      },
      data: { status: 'CONFIRMED', fulfilledAt: now, reviewedById: actor.id, reviewedAt: now },
    });
    if (!changed.count) throw httpError(409, 'The record status changed. Reload and try again.');

    const creditEntry = await postOrderCredit(tx, actor, existing, total);
    const updatedOrder = await tx.customerOrder.findUnique({ where: { id }, include: orderInclude });
    await tx.auditLog.create({
      data: {
        businessId: actor.businessId,
        userId: actor.id,
        action: 'CUSTOMER_TAKEN_RECORD_CONFIRMED',
        entityType: 'CustomerOrder',
        entityId: id,
        before: toJsonState(existing),
        after: {
          ...toJsonState(updatedOrder),
          total,
          creditEntryId: creditEntry.id,
        },
      },
    });
    return updatedOrder;
  });
  return { order: serialize(order) };
}
