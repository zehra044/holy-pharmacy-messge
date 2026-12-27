import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { JWT_SECRET } from '../config/env.js';

function unauthorized(message = 'Authentication required') {
  const err = new Error(message);
  err.status = 401;
  return err;
}

function verifyRequestToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    throw unauthorized('Invalid or expired token');
  }
}

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      throw unauthorized();
    }

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch {
      throw unauthorized('Invalid or expired token');
    }
    if (payload.accountType === 'CUSTOMER' || !payload.userId || !payload.businessId) {
      throw unauthorized('Employee authentication required');
    }

    // Check the user still exists and is still active.
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, businessId: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw unauthorized('Invalid or expired token');
    }

    // Use the database values, not the token's, so role changes apply immediately.
    req.user = { id: user.id, businessId: user.businessId, role: user.role };
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireCustomerAuth(req, res, next) {
  try {
    const payload = verifyRequestToken(req);
    if (payload.accountType !== 'CUSTOMER' || !payload.customerAccountId) {
      throw unauthorized('Customer authentication required');
    }

    const account = await prisma.customerAccount.findUnique({
      where: { id: payload.customerAccountId },
      select: {
        id: true,
        businessId: true,
        customerId: true,
        isActive: true,
        customer: { select: { isActive: true } },
      },
    });
    if (
      !account ||
      !account.isActive ||
      !account.customer.isActive ||
      account.businessId !== payload.businessId ||
      account.customerId !== payload.customerId
    ) {
      throw unauthorized('Invalid or expired token');
    }

    req.customer = {
      accountType: 'CUSTOMER',
      id: account.id,
      customerId: account.customerId,
      businessId: account.businessId,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireOrderAuth(req, res, next) {
  try {
    const payload = verifyRequestToken(req);
    if (payload.accountType === 'CUSTOMER') {
      const account = await prisma.customerAccount.findUnique({
        where: { id: payload.customerAccountId },
        select: {
          id: true,
          businessId: true,
          customerId: true,
          isActive: true,
          customer: { select: { isActive: true } },
        },
      });
      if (
        !account ||
        !account.isActive ||
        !account.customer.isActive ||
        account.businessId !== payload.businessId ||
        account.customerId !== payload.customerId
      ) {
        throw unauthorized('Invalid or expired token');
      }
      req.orderActor = {
        type: 'CUSTOMER',
        id: account.id,
        businessId: account.businessId,
        customerId: account.customerId,
      };
    } else {
      if (!payload.userId || !payload.businessId) {
        throw unauthorized('Employee authentication required');
      }
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: { id: true, businessId: true, role: true, isActive: true },
      });
      if (!user || !user.isActive || user.businessId !== payload.businessId) {
        throw unauthorized('Invalid or expired token');
      }
      req.orderActor = {
        type: 'EMPLOYEE',
        id: user.id,
        businessId: user.businessId,
        role: user.role,
      };
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      const err = new Error('You do not have permission to do this');
      err.status = 403;
      return next(err);
    }
    next();
  };
}