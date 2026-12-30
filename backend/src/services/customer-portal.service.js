import { Prisma } from '@prisma/client';
import prisma from '../config/prisma.js';
import { calculateInvoiceTotal } from '../utils/order-money.js';

const ZERO = new Prisma.Decimal(0);
const invoiceInclude = { items: { orderBy: { createdAt: 'asc' } } };

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function serializeInvoice(invoice) {
  return {
    ...invoice,
    amount: invoice.amount.toFixed(2),
    totalAmount: invoice.amount.toFixed(2),
    items: invoice.items.map((item) => ({
      ...item,
      quantity: item.quantity.toFixed(3),
      unitPrice: item.unitPrice?.toFixed(2) ?? null,
    })),
  };
}

function serializePayment(payment, customerName) {
  return {
    ...payment,
    receiptNumber: payment.receiptNumber ?? null,
    amount: payment.amount.toFixed(2),
    method: 'CASH',
    createdBy: { fullName: customerName },
    invoiceId: payment.invoiceId ?? null,
    invoiceNumber: payment.invoice?.invoiceNumber ?? null,
    invoiceDate: payment.invoice?.collectionDate ?? null,
  };
}

async function attachReceiptNumbers(payments, db = prisma) {
  if (payments.length === 0) return payments;
  const ids = payments.map((payment) => Prisma.sql`${payment.id}::uuid`);
  const receipts = await db.$queryRaw`
    SELECT "id", "receiptNumber"
    FROM "CustomerWorkspacePayment"
    WHERE "id" IN (${Prisma.join(ids)})
  `;
  const byId = new Map(receipts.map((receipt) => [receipt.id, receipt.receiptNumber]));
  return payments.map((payment) => ({ ...payment, receiptNumber: byId.get(payment.id) ?? null }));
}

async function serializeInvoicesWithBalances(accountId, invoices) {
  const payments = await prisma.customerWorkspacePayment.groupBy({
    by: ['invoiceId'],
    where: { accountId, invoiceId: { not: null }, status: 'POSTED' },
    _sum: { amount: true },
  });
  const paidByInvoice = new Map(payments.map((payment) => [payment.invoiceId, payment._sum.amount ?? ZERO]));
  return invoices.map((invoice) => {
    const paid = paidByInvoice.get(invoice.id) ?? ZERO;
    const due = invoice.amount.minus(paid);
    const remaining = invoice.status === 'POSTED' && due.gt(0) ? due : ZERO;
    return {
      ...serializeInvoice(invoice),
      paidAmount: paid.toFixed(2),
      remainingAmount: remaining.toFixed(2),
    };
  });
}

function sameInvoice(invoice, input) {
  if (
    invoice.invoiceNumber !== input.invoiceNumber ||
    (invoice.notes ?? null) !== (input.notes ?? null) ||
    invoice.collectionDate.getTime() !== input.collectionDate.getTime() ||
    invoice.items.length !== input.items.length
  ) {
    return false;
  }

  const unmatchedItems = [...invoice.items];
  return input.items.every((submitted) => {
    const index = unmatchedItems.findIndex((item) =>
      item.productName === submitted.productName &&
      item.quantity.equals(submitted.quantity) &&
      item.unitPrice?.equals(submitted.unitPrice) &&
      (item.notes ?? null) === (submitted.notes ?? null)
    );
    if (index < 0) return false;
    unmatchedItems.splice(index, 1);
    return true;
  });
}

async function findInvoiceByKey(accountId, idempotencyKey) {
  return prisma.customerWorkspaceInvoice.findUnique({
    where: { accountId_idempotencyKey: { accountId, idempotencyKey } },
    include: invoiceInclude,
  });
}

async function getBalanceDetail(accountId) {
  const [account, invoices, payments] = await Promise.all([
    prisma.customerWorkspaceAccount.findUnique({
      where: { id: accountId },
      select: { currency: true },
    }),
    prisma.customerWorkspaceInvoice.aggregate({
      where: { accountId, status: 'POSTED' },
      _sum: { amount: true },
    }),
    prisma.customerWorkspacePayment.aggregate({
      where: { accountId, status: 'POSTED' },
      _sum: { amount: true },
    }),
  ]);
  if (!account) throw httpError(401, 'Customer workspace account is unavailable');

  const totalCredit = invoices._sum.amount ?? ZERO;
  const totalPayments = payments._sum.amount ?? ZERO;
  return {
    currency: account.currency,
    totalCredit: totalCredit.toFixed(2),
    totalPayments: totalPayments.toFixed(2),
    balance: totalCredit.minus(totalPayments).toFixed(2),
  };
}

export async function getProfile(actor) {
  const customerWorkspace = await prisma.customerWorkspaceAccount.findUnique({
    where: { id: actor.id },
    select: {
      id: true,
      username: true,
      customerName: true,
      phone: true,
      currency: true,
    },
  });
  if (!customerWorkspace) throw httpError(401, 'Customer workspace account is unavailable');
  return { customerWorkspace };
}

export async function getSummary(actor) {
  const { customerWorkspace } = await getProfile(actor);
  const [balance, invoices, payments, products] = await Promise.all([
    getBalanceDetail(actor.id),
    prisma.customerWorkspaceInvoice.findMany({
      where: { accountId: actor.id },
      include: invoiceInclude,
      orderBy: [{ collectionDate: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.customerWorkspacePayment.findMany({
      where: { accountId: actor.id },
      include: { invoice: { select: { invoiceNumber: true, collectionDate: true } } },
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
    }),
    prisma.customerWorkspaceProduct.findMany({
      where: { accountId: actor.id },
      orderBy: [{ updatedAt: 'desc' }, { name: 'asc' }],
      take: 100,
    }),
  ]);
  return {
    balance: { ...balance, customerId: actor.id },
    invoices: await serializeInvoicesWithBalances(actor.id, invoices),
    payments: (await attachReceiptNumbers(payments)).map((payment) => serializePayment(payment, customerWorkspace.customerName)),
    products: products.map((product) => ({
      id: product.id,
      name: product.name,
      lastUnitPrice: product.lastUnitPrice?.toFixed(2) ?? null,
      stockQuantity: product.stockQuantity.toFixed(3),
    })),
  };
}

export async function listInvoices(actor) {
  const invoices = await prisma.customerWorkspaceInvoice.findMany({
    where: { accountId: actor.id },
    include: invoiceInclude,
    orderBy: [{ collectionDate: 'desc' }, { createdAt: 'desc' }],
    take: 100,
  });
  return { invoices: await serializeInvoicesWithBalances(actor.id, invoices) };
}

export async function listProducts(actor) {
  const products = await prisma.customerWorkspaceProduct.findMany({
    where: { accountId: actor.id },
    orderBy: [{ updatedAt: 'desc' }, { name: 'asc' }],
    take: 100,
  });
  return {
    products: products.map((product) => ({
      id: product.id,
      name: product.name,
      lastUnitPrice: product.lastUnitPrice?.toFixed(2) ?? null,
      stockQuantity: product.stockQuantity.toFixed(3),
    })),
  };
}

export async function getInvoice(actor, id) {
  const invoice = await prisma.customerWorkspaceInvoice.findFirst({
    where: { id, accountId: actor.id },
    include: invoiceInclude,
  });
  if (!invoice) throw httpError(404, 'Invoice not found');
  return { invoice: serializeInvoice(invoice) };
}

export async function createInvoice(actor, input) {
  const existing = await findInvoiceByKey(actor.id, input.idempotencyKey);
  if (existing) {
    if (!sameInvoice(existing, input)) {
      throw httpError(409, 'This idempotency key was already used for a different invoice');
    }
    return {
      invoice: serializeInvoice(existing),
      alreadyRecorded: true,
      balance: await getBalanceDetail(actor.id),
    };
  }

  try {
    const amount = calculateInvoiceTotal(input.items.map((item) => ({
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })));
    const invoice = await prisma.$transaction(async (tx) => {
      const created = await tx.customerWorkspaceInvoice.create({
        data: {
          accountId: actor.id,
          idempotencyKey: input.idempotencyKey,
          invoiceNumber: input.invoiceNumber,
          notes: input.notes,
          collectionDate: input.collectionDate,
          amount,
          items: {
            create: input.items.map((item) => ({
              productName: item.productName,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              notes: item.notes,
            })),
          },
        },
        include: invoiceInclude,
      });

      const products = new Map();
      for (const item of input.items) {
        const nameKey = item.productName.toLocaleLowerCase('en-US');
        const current = products.get(nameKey);
        products.set(nameKey, {
          ...item,
          quantity: current
            ? new Prisma.Decimal(current.quantity).plus(item.quantity).toFixed(3)
            : item.quantity,
        });
      }
      for (const [nameKey, item] of products) {
        await tx.customerWorkspaceProduct.upsert({
          where: { accountId_nameKey: { accountId: actor.id, nameKey } },
          create: {
            accountId: actor.id,
            name: item.productName,
            nameKey,
            lastUnitPrice: item.unitPrice,
            stockQuantity: item.quantity,
          },
          update: {
            name: item.productName,
            lastUnitPrice: item.unitPrice,
            stockQuantity: { increment: item.quantity },
          },
        });
      }
      return created;
    });
    return {
      invoice: serializeInvoice(invoice),
      alreadyRecorded: false,
      balance: await getBalanceDetail(actor.id),
    };
  } catch (error) {
    if (error.code !== 'P2002') throw error;

    const winner = await findInvoiceByKey(actor.id, input.idempotencyKey);
    if (winner && sameInvoice(winner, input)) {
      return {
        invoice: serializeInvoice(winner),
        alreadyRecorded: true,
        balance: await getBalanceDetail(actor.id),
      };
    }

    if (input.invoiceNumber) {
      const duplicateInvoice = await prisma.customerWorkspaceInvoice.findFirst({
        where: { accountId: actor.id, invoiceNumber: input.invoiceNumber },
        select: { id: true },
      });
      if (duplicateInvoice) throw httpError(409, 'This invoice number has already been recorded');
    }
    throw httpError(409, 'This idempotency key was already used for a different invoice');
  }
}

function samePayment(payment, input) {
  return payment.amount.equals(input.amount) &&
    payment.invoiceId === input.invoiceId &&
    payment.receiptNumber === input.receiptNumber &&
    (!input.paymentDate || payment.paymentDate.getTime() === input.paymentDate.getTime());
}

export async function createPayment(actor, input) {
  const uniqueWhere = {
    accountId_idempotencyKey: { accountId: actor.id, idempotencyKey: input.idempotencyKey },
  };
  const existing = await prisma.customerWorkspacePayment.findUnique({
    where: uniqueWhere,
    include: { invoice: { select: { invoiceNumber: true, collectionDate: true } } },
  });
  if (existing) {
    const [existingWithReceipt] = await attachReceiptNumbers([existing]);
    if (!samePayment(existingWithReceipt, input)) {
      throw httpError(409, 'This idempotency key was already used for a different payment');
    }
    const profile = await getProfile(actor);
    return {
      payment: serializePayment(existingWithReceipt, profile.customerWorkspace.customerName),
      alreadyRecorded: true,
      balance: await getBalanceDetail(actor.id),
    };
  }

  try {
    const payment = await prisma.$transaction(async (tx) => {
      const invoice = await tx.customerWorkspaceInvoice.findFirst({
        where: { id: input.invoiceId, accountId: actor.id, status: 'POSTED' },
        select: { id: true, amount: true },
      });
      if (!invoice) throw httpError(404, 'Choose a recorded purchase that is still posted');

      const invoicePayments = await tx.customerWorkspacePayment.aggregate({
        where: { accountId: actor.id, invoiceId: invoice.id, status: 'POSTED' },
        _sum: { amount: true },
      });
      const [credits, payments] = await Promise.all([
        tx.customerWorkspaceInvoice.aggregate({
          where: { accountId: actor.id, status: 'POSTED' },
          _sum: { amount: true },
        }),
        tx.customerWorkspacePayment.aggregate({
          where: { accountId: actor.id, status: 'POSTED' },
          _sum: { amount: true },
        }),
      ]);
      const accountBalance = (credits._sum.amount ?? ZERO).minus(payments._sum.amount ?? ZERO);
      const invoiceRemaining = invoice.amount.minus(invoicePayments._sum.amount ?? ZERO);
      const amount = new Prisma.Decimal(input.amount);
      if (amount.gt(invoiceRemaining)) {
        throw httpError(400, `Payment is greater than the selected purchase balance of ${invoiceRemaining.toFixed(2)}`);
      }
      if (amount.gt(accountBalance)) {
        throw httpError(400, `Payment is greater than your total outstanding balance of ${accountBalance.toFixed(2)}`);
      }

      const createdPayment = await tx.customerWorkspacePayment.create({
        data: {
          accountId: actor.id,
          invoiceId: invoice.id,
          idempotencyKey: input.idempotencyKey,
          amount: input.amount,
          ...(input.paymentDate && { paymentDate: input.paymentDate }),
        },
        include: { invoice: { select: { invoiceNumber: true, collectionDate: true } } },
      });
      await tx.$executeRaw`
        UPDATE "CustomerWorkspacePayment"
        SET "receiptNumber" = ${input.receiptNumber}
        WHERE "id" = ${createdPayment.id}::uuid
      `;
      return { ...createdPayment, receiptNumber: input.receiptNumber };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    const profile = await getProfile(actor);
    return {
      payment: serializePayment(payment, profile.customerWorkspace.customerName),
      alreadyRecorded: false,
      balance: await getBalanceDetail(actor.id),
    };
  } catch (error) {
    if (error.code === 'P2034') {
      throw httpError(409, 'The purchase balance changed. Reload and try again.');
    }
    if (error.code !== 'P2002') throw error;
    const winner = await prisma.customerWorkspacePayment.findUnique({
      where: uniqueWhere,
      include: { invoice: { select: { invoiceNumber: true, collectionDate: true } } },
    });
    const [winnerWithReceipt] = winner ? await attachReceiptNumbers([winner]) : [];
    if (!winnerWithReceipt || !samePayment(winnerWithReceipt, input)) {
      throw httpError(409, 'This idempotency key was already used for a different payment');
    }
    const profile = await getProfile(actor);
    return {
      payment: serializePayment(winnerWithReceipt, profile.customerWorkspace.customerName),
      alreadyRecorded: true,
      balance: await getBalanceDetail(actor.id),
    };
  }
}
