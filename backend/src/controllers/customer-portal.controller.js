import * as customerPortalService from '../services/customer-portal.service.js';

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
