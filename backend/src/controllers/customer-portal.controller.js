import * as customerPortalService from '../services/customer-portal.service.js';
import { validateCreateCustomerPayment } from '../validators/payment.validator.js';
import * as paymentService from '../services/payment.service.js';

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

export async function createPayment(req, res, next) {
  try {
    const { errors, value } = validateCreateCustomerPayment(req.body);
    if (errors.length) {
      return res.status(400).json({ error: 'Validation failed', details: errors });
    }
    const { payment, created, balance, currency } = await paymentService.createCustomerPayment(
      req.customer,
      value
    );
    res.status(created ? 201 : 200).json({
      payment,
      alreadyRecorded: !created,
      balance,
      currency,
    });
  } catch (error) {
    next(error);
  }
}
