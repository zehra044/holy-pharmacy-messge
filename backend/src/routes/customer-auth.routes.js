import { Router } from 'express';
import * as controller from '../controllers/customer-auth.controller.js';
import { requireCustomerAuth } from '../middleware/auth.js';

const router = Router();

router.post('/login', controller.login);
router.post('/register', controller.register);
router.get('/me', requireCustomerAuth, controller.me);

export default router;
