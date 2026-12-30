import * as customerPortalService from '../services/customer-portal.service.js';
import {
  validateCustomerWorkspaceInvoice,
  validateCustomerWorkspacePayment,
} from '../validators/customer-workspace.validator.js';
import { isUuid } from '../utils/uuid.js';

export async function getProfile(req, res, next) {
  try {
    res.status(200).json(await customerPortalService.getProfile(req.customer));
  } catch (error) {
    next(error);
  }
}

export async function getSummary(req, res, next) {
  try {
    res.status(200).json(await customerPortalService.getSummary(req.customer));
  } catch (error) {
    next(error);
  }
}

export async function listInvoices(req, res, next) {
  try {
    res.status(200).json(await customerPortalService.listInvoices(req.customer));
  } catch (error) {
    next(error);
  }
}

export async function listProducts(req, res, next) {
  try {
    res.status(200).json(await customerPortalService.listProducts(req.customer));
  } catch (error) {
    next(error);
  }
}

export async function getInvoice(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid invoice id' });
    res.status(200).json(await customerPortalService.getInvoice(req.customer, req.params.id));
  } catch (error) {
    next(error);
  }
}

export async function createInvoice(req, res, next) {
  try {
    const { errors, value } = validateCustomerWorkspaceInvoice(req.body);
    if (errors.length) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    const result = await customerPortalService.createInvoice(req.customer, value);
    res.status(result.alreadyRecorded ? 200 : 201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function createPayment(req, res, next) {
  try {
    const { errors, value } = validateCustomerWorkspacePayment(req.body);
    if (errors.length) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    const result = await customerPortalService.createPayment(req.customer, value);
    res.status(result.alreadyRecorded ? 200 : 201).json(result);
  } catch (error) {
    next(error);
  }
}
