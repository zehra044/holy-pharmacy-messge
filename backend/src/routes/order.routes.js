import { Router } from 'express';
import * as controller from '../controllers/order.controller.js';
import {
  requireAuth,
  requireCustomerAuth,
  requireOrderAuth,
} from '../middleware/auth.js';

const router = Router();

router.post('/', requireCustomerAuth, controller.create);
router.get('/', requireOrderAuth, controller.list);
router.get('/:id', requireOrderAuth, controller.get);
router.patch('/:id/cancel', requireCustomerAuth, controller.cancel);
router.patch('/:id/review', requireAuth, controller.review);
router.patch('/:id/fulfill', requireAuth, controller.fulfill);
router.post('/:id/confirm-taken', requireAuth, controller.confirmTaken);

export default router;
