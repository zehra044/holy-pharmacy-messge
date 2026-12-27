import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { JWT_SECRET, JWT_EXPIRES_IN } from '../config/env.js';

const invalid = () => {
  const error = new Error('Invalid business, phone number or password');
  error.status = 401;
  return error;
};

export async function login({ businessId, businessName }, phone, password) {
  if (businessName) {
    const businesses = await prisma.business.findMany({
      where: { name: { equals: businessName, mode: 'insensitive' } },
      select: { id: true },
      take: 2,
    });
    if (businesses.length !== 1) throw invalid();
    businessId = businesses[0].id;
  }

  const account = await prisma.customerAccount.findFirst({
    where: {
      businessId,
      isActive: true,
      customer: { phone, isActive: true },
    },
    select: {
      id: true,
      businessId: true,
      customerId: true,
      passwordHash: true,
    },
  });

  if (!account || !(await bcrypt.compare(password, account.passwordHash))) {
    throw invalid();
  }

  const token = jwt.sign(
    {
      accountType: 'CUSTOMER',
      customerAccountId: account.id,
      customerId: account.customerId,
      businessId: account.businessId,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );

  return { token, customerAccount: await getProfile(account.id) };
}

export async function getProfile(customerAccountId) {
  const account = await prisma.customerAccount.findUnique({
    where: { id: customerAccountId },
    select: {
      id: true,
      businessId: true,
      customerId: true,
      customer: { select: { name: true, phone: true } },
      business: { select: { name: true, currency: true } },
    },
  });
  if (!account) throw invalid();
  return account;
}
