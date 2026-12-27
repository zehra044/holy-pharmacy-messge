import { isUuid } from '../utils/uuid.js';
import { normalizePhone } from '../utils/phone.js';

export function validateCreateCustomerAccount(body) {
  const errors = [];
  const customerId = body?.customerId;
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!isUuid(customerId)) errors.push('customerId must be a valid id');
  if (password.length < 8 || password.length > 128) {
    errors.push('password must be between 8 and 128 characters');
  }

  return { errors, value: { customerId, password } };
}

export function validateCustomerLogin(body) {
  const errors = [];
  const businessId = body?.businessId;
  const rawBusinessName = body?.businessName;
  const businessName = typeof rawBusinessName === 'string'
    ? rawBusinessName.trim().replace(/\s+/g, ' ')
    : '';
  const phone = normalizePhone(body?.phone);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (businessName && businessId) {
    errors.push('Provide a businessName or businessId, not both');
  } else if (businessName) {
    if (businessName.length > 255) errors.push('businessName must be 255 characters or fewer');
  } else if (!isUuid(businessId)) {
    errors.push('A valid business name is required');
  }
  if (!phone) errors.push('A valid phone number is required');
  if (!password || password.length > 128) errors.push('Password is required');

  return { errors, value: { businessId: businessName ? undefined : businessId, businessName: businessName || undefined, phone, password } };
}
