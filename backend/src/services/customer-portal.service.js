import prisma from '../config/prisma.js';
import { getBalanceDetail } from './balance.service.js';

const paymentSelect = {
  id: true,
  amount: true,
  method: true,
  paymentDate: true,
  status: true,
  reversalReason: true,
  createdBy: { select: { fullName: true } },
  createdByCustomer: {
    select: { customer: { select: { name: true } } },
  },
};

const creditSelect = {
  id: true,
  amount: true,
  description: true,
  entryDate: true,
  status: true,
  reversalReason: true,
  createdBy: { select: { fullName: true } },
  createdByCustomer: {
    select: { customer: { select: { name: true } } },
  },
};

export async function getProfile(actor) {
  const [customer, business] = await Promise.all([
    prisma.customer.findFirst({
      where: { id: actor.customerId, businessId: actor.businessId },
      select: { id: true, name: true, phone: true },
    }),
    prisma.business.findUnique({
      where: { id: actor.businessId },
      select: { name: true, currency: true },
    }),
  ]);
  return { customer, business };
}

export async function getSummary(actor) {
  const where = { businessId: actor.businessId, customerId: actor.customerId };
  const [balance, payments, credits] = await Promise.all([
    getBalanceDetail(actor.businessId, actor.customerId),
    prisma.payment.findMany({
      where,
      select: paymentSelect,
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      take: 10,
    }),
    prisma.creditEntry.findMany({
      where,
      select: creditSelect,
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      take: 10,
    }),
  ]);
  const serializedCredits = credits.map((item) => ({
    ...item,
    amount: item.amount.toFixed(2),
    createdBy: item.createdBy ?? {
      fullName: item.createdByCustomer.customer.name,
    },
    createdByCustomer: undefined,
  }));
  return {
    balance,
    payments: payments.map((item) => ({
      ...item,
      amount: item.amount.toFixed(2),
      createdBy: item.createdBy ?? {
        fullName: item.createdByCustomer.customer.name,
      },
      createdByCustomer: undefined,
    })),
    credits: serializedCredits,
  };
}
