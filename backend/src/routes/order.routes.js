import { Router } from 'express';
import * as controller from '../controllers/order.controller.js';
import {
  requireAuth,
  requireOrderAuth,
} from '../middleware/auth.js';

const router = Router();

router.get('/', requireOrderAuth, controller.list);
router.get('/:id', requireOrderAuth, controller.get);
router.patch('/:id/review', requireAuth, controller.review);
router.patch('/:id/fulfill', requireAuth, controller.fulfill);
router.post('/:id/confirm-taken', requireAuth, controller.confirmTaken);

export default router;
