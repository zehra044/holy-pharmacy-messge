import { validateCustomerLogin } from '../validators/customer-account.validator.js';
import * as customerAuthService from '../services/customer-auth.service.js';

export async function login(req, res, next) {
  try {
    const { errors, value } = validateCustomerLogin(req.body);
    if (errors.length) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    res.status(200).json(await customerAuthService.login(value, value.phone, value.password));
  } catch (error) {
    next(error);
  }
}

export async function me(req, res, next) {
  try {
    const customerAccount = await customerAuthService.getProfile(req.customer.id);
    res.status(200).json({ customerAccount });
  } catch (error) {
    next(error);
  }
}
