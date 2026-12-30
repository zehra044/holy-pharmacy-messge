import { Router } from 'express';
import * as controller from '../controllers/customer-portal.controller.js';
import { requireCustomerAuth } from '../middleware/auth.js';

const router = Router();

router.use(requireCustomerAuth);
router.get('/profile', controller.getProfile);
router.get('/summary', controller.getSummary);
router.get('/products', controller.listProducts);
router.get('/invoices', controller.listInvoices);
router.get('/invoices/:id', controller.getInvoice);
router.post('/invoices', controller.createInvoice);
router.post('/payments', controller.createPayment);

export default router;
