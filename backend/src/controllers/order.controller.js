import { isUuid } from '../utils/uuid.js';
import {
  validateCreateOrder,
  validateOrderListQuery,
  validateOrderPrices,
  validateOrderReview,
} from '../validators/order.validator.js';
import * as orderService from '../services/order.service.js';

function invalidId(res) {
  return res.status(400).json({ error: 'Invalid order id' });
}

function validationFailure(res, errors) {
  return res.status(400).json({ error: 'Validation failed', details: errors });
}

export async function create(req, res, next) {
  try {
    const { errors, value } = validateCreateOrder(req.body);
    if (errors.length) return validationFailure(res, errors);
    const result = await orderService.createOrder(req.customer, value);
    res.status(result.alreadyRecorded ? 200 : 201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function list(req, res, next) {
  try {
    const { errors, value } = validateOrderListQuery(req.query);
    if (errors.length) return validationFailure(res, errors);
    res.status(200).json(await orderService.listOrders(req.orderActor, value));
  } catch (error) {
    next(error);
  }
}

export async function get(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return invalidId(res);
    res.status(200).json(await orderService.getOrder(req.orderActor, req.params.id));
  } catch (error) {
    next(error);
  }
}

export async function cancel(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return invalidId(res);
    res.status(200).json(await orderService.cancelOrder(req.customer, req.params.id));
  } catch (error) {
    next(error);
  }
}

export async function review(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return invalidId(res);
    const { errors, value } = validateOrderReview(req.body);
    if (errors.length) return validationFailure(res, errors);
    res.status(200).json(await orderService.reviewOrder(req.user, req.params.id, value));
  } catch (error) {
    next(error);
  }
}

export async function fulfill(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return invalidId(res);
    const { errors, value } = validateOrderPrices(req.body, true);
    if (errors.length) return validationFailure(res, errors);
    res.status(200).json(await orderService.fulfillOrder(req.user, req.params.id, value));
  } catch (error) {
    next(error);
  }
}

export async function confirmTaken(req, res, next) {
  try {
    if (!isUuid(req.params.id)) return invalidId(res);
    const { errors, value } = validateOrderPrices(req.body);
    if (errors.length) return validationFailure(res, errors);
    res.status(200).json(await orderService.confirmTakenOrder(req.user, req.params.id, value));
  } catch (error) {
    next(error);
  }
}
