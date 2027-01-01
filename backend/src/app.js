import express from 'express';
import authRoutes from './routes/auth.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import userRoutes from './routes/user.routes.js';
import customerRoutes from './routes/customer.routes.js';
import creditRoutes from './routes/credit.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import templateRoutes from './routes/template.routes.js';
import reminderRoutes from './routes/reminder.routes.js';
import customerAuthRoutes from './routes/customer-auth.routes.js';
import customerPortalRoutes from './routes/customer-portal.routes.js';
import orderRoutes from './routes/order.routes.js';
import prisma from './config/prisma.js';

// ...
const app = express();

const allowedOrigins = (process.env.CORS_ORIGINS || '*')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (allowedOrigins.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (origin && allowedOrigins.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  if (origin) res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json());
app.use('/api/payments', paymentRoutes);
app.use('/api/users', userRoutes);
app.use('/api/credit-entries', creditRoutes);
// ...
app.use('/api/message-templates', templateRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/customer-auth', customerAuthRoutes);
app.use('/api/customer-portal', customerPortalRoutes);
app.use('/api/orders', orderRoutes);
// ...
app.use('/api/customers', customerRoutes);
app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      status: 'ok',
      message: 'Holy Pharmacy API is running',
      database: 'connected',
    });
  } catch {
    res.status(503).json({
      status: 'error',
      message: 'API is running but database connection failed',
      database: 'disconnected',
    });
  }
});

app.use('/api/auth', authRoutes);

// These two must stay last.
app.use(notFound);
app.use(errorHandler);




export default app;
