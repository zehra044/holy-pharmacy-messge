import { Router } from 'express';
import * as controller from '../controllers/customer-account.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRole('OWNER', 'MANAGER'));
router.post('/', controller.create);
router.get('/for-customer/:customerId', controller.getForCustomer);
router.get('/:id', controller.get);

export default router;
