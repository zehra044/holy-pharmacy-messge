import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { JWT_SECRET, JWT_EXPIRES_IN } from '../config/env.js';

const invalid = () => {
  const error = new Error('Invalid username or password');
  error.status = 401;
  return error;
};

function conflict(message) {
  const error = new Error(message);
  error.status = 409;
  return error;
}

const accountSelect = {
  id: true,
  username: true,
  customerName: true,
  phone: true,
  currency: true,
  passwordHash: true,
  isActive: true,
};

function profile(account) {
  return {
    id: account.id,
    username: account.username,
    customerName: account.customerName,
    phone: account.phone,
    currency: account.currency,
  };
}

function issueToken(account) {
  return jwt.sign(
    { accountType: 'CUSTOMER', customerWorkspaceAccountId: account.id },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function signedIn(account) {
  return { token: issueToken(account), customerWorkspace: profile(account) };
}

export async function register(input) {
  const registrationKey = createHash('sha256')
    .update(input.usernameKey)
    .digest('hex');

  try {
    const account = await prisma.$transaction(async (tx) => {
      const existing = await tx.customerWorkspaceAccount.findFirst({
        where: { usernameKey: input.usernameKey },
        select: { id: true },
      });
      if (existing) {
        throw conflict('That username is already in use');
      }

      const passwordHash = await bcrypt.hash(input.password, 12);
      return tx.customerWorkspaceAccount.create({
        data: {
          registrationKey,
          username: input.username,
          usernameKey: input.usernameKey,
          customerName: input.customerName,
          phone: input.phone,
          passwordHash,
          currency: input.currency,
        },
        select: accountSelect,
      });
    });
    return signedIn(account);
  } catch (error) {
    if (error.code === 'P2002' || error.code === 'P2034') {
      throw conflict('That username is already in use');
    }
    throw error;
  }
}

export async function login(input) {
  const accounts = await prisma.customerWorkspaceAccount.findMany({
    where: {
      usernameKey: input.usernameKey,
      isActive: true,
    },
    select: accountSelect,
  });

  const matches = [];
  for (const account of accounts) {
    if (await bcrypt.compare(input.password, account.passwordHash)) matches.push(account);
  }
  if (matches.length !== 1) throw invalid();
  return signedIn(matches[0]);
}

export async function getProfile(customerWorkspaceAccountId) {
  const account = await prisma.customerWorkspaceAccount.findUnique({
    where: { id: customerWorkspaceAccountId },
    select: accountSelect,
  });
  if (!account || !account.isActive) throw invalid();
  return { customerWorkspace: profile(account) };
}
