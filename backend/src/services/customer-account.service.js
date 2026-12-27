import bcrypt from 'bcryptjs';
import prisma from '../config/prisma.js';

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const accountSelect = {
  id: true,
  businessId: true,
  customerId: true,
  isActive: true,
  createdAt: true,
  customer: { select: { name: true, phone: true } },
  business: { select: { name: true } },
};

export async function createCustomerAccount(actor, { customerId, password }) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({
      where: { id: customerId, businessId: actor.businessId },
      select: { id: true, name: true, phone: true, isActive: true },
    });
    if (!customer) throw httpError(404, 'Customer not found');
    if (!customer.isActive) throw httpError(400, 'Cannot create portal access for an inactive customer');

    const passwordHash = await bcrypt.hash(password, 12);
    const account = await tx.customerAccount.create({
      data: {
        businessId: actor.businessId,
        customerId,
        passwordHash,
      },
      select: accountSelect,
    });

    await tx.auditLog.create({
      data: {
        businessId: actor.businessId,
        userId: actor.id,
        action: 'CUSTOMER_ACCOUNT_CREATED',
        entityType: 'CustomerAccount',
        entityId: account.id,
        after: { customerId, customerName: customer.name },
      },
    });

    return { account };
  }).catch((error) => {
    if (error.code === 'P2002') {
      throw httpError(409, 'This customer already has portal access');
    }
    throw error;
  });
}

export async function getCustomerAccount(actor, id) {
  const account = await prisma.customerAccount.findFirst({
    where: { id, businessId: actor.businessId },
    select: accountSelect,
  });
  if (!account) throw httpError(404, 'Customer account not found');
  return { account };
}

export async function getCustomerAccountForCustomer(actor, customerId) {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, businessId: actor.businessId },
    select: { id: true },
  });
  if (!customer) throw httpError(404, 'Customer not found');

  const account = await prisma.customerAccount.findFirst({
    where: { businessId: actor.businessId, customerId },
    select: accountSelect,
  });
  return { account };
}
