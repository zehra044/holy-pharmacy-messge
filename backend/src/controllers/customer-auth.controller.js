import {
  validateCustomerWorkspaceLogin,
  validateCustomerWorkspaceRegistration,
} from '../validators/customer-workspace.validator.js';
import * as customerAuthService from '../services/customer-auth.service.js';

export async function login(req, res, next) {
  try {
    const { errors, value } = validateCustomerWorkspaceLogin(req.body);
    if (errors.length) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    res.status(200).json(await customerAuthService.login(value));
  } catch (error) {
    next(error);
  }
}

export async function register(req, res, next) {
  try {
    const { errors, value } = validateCustomerWorkspaceRegistration(req.body);
    if (errors.length) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    res.status(201).json(await customerAuthService.register(value));
  } catch (error) {
    next(error);
  }
}

export async function me(req, res, next) {
  try {
    res.status(200).json(await customerAuthService.getProfile(req.customer.id));
  } catch (error) {
    next(error);
  }
}
