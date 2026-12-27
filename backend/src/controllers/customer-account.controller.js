import { isUuid } from '../utils/uuid.js';
import {
  validateCreateCustomerAccount,
} from '../validators/customer-account.validator.js';
import * as customerAccountService from '../services/customer-account.service.js';

export async function create(req, res, next) {
  try {
    const { errors, value } = validateCreateCustomerAccount(req.body);
    if (errors.length) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    const result = await customerAccountService.createCustomerAccount(req.user, value);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function get(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid customer account id' });
    const result = await customerAccountService.getCustomerAccount(req.user, req.params.id);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getForCustomer(req, res, next) {
  try {
    if (!isUuid(req.params.customerId)) {
      return res.status(400).json({ error: 'Invalid customer id' });
    }
    const result = await customerAccountService.getCustomerAccountForCustomer(
      req.user,
      req.params.customerId
    );
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}
