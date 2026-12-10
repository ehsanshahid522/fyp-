/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  RoadRescue AI — Backend Server
 *  Port: 5000
 * ═══════════════════════════════════════════════════════════════════════════
 */

const path = require('path');
const http = require('http');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const errorHandler = require('./middleware/errorMiddleware');

// ── Import all routes from single api.js ──────────────────────────────────
const {
  authRouter,
  requestRouter,
  feedbackRouter,
  chatRouter,
  notifRouter,
  profileRouter,
  earningsRouter,
  adminRouter,
  supportRouter,
  paymentRouter,
} = require('./routes/api');
const { initFirebaseAdmin } = require('./services/firebaseAdmin');
const aiRouter = require('./routes/ai');
const { attachSocketServer } = require('./realtime/socketServer');
const app = express();
const httpServer = http.createServer(app);
const PORT = process.env.PORT || 5000;
const allowedOrigins = new Set(
  (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);
if (process.env.NODE_ENV !== 'production') {
  ['http://localhost:8081', 'http://localhost:19006', 'http://localhost:3000']
    .forEach((origin) => allowedOrigins.add(origin));
}

// ── Middleware ────────────────────────────────────────────────────────────
app.disable('x-powered-by');
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
}));
app.use(express.json({ limit: '1mb' }));
// ── Mount Routes ──────────────────────────────────────────────────────────
app.use('/api/auth', authRouter);
app.use('/api/requests', requestRouter);
app.use('/api/feedback', feedbackRouter);
app.use('/api/chat', chatRouter);
app.use('/api/notifications', notifRouter);
app.use('/api/profile', profileRouter);
app.use('/api/earnings', earningsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/support', supportRouter);
app.use('/api/payments', paymentRouter);
app.use('/api/ai', aiRouter);
// ── Health Check ──────────────────────────────────────────────────────────
app.get('/', (_req, res) =>
  res.json({
    status: '✅ Running',
    service: 'RoadRescue AI Backend',
    version: '2.0.0',
    routes: [
      '/api/auth',
      '/api/requests',
      '/api/feedback',
      '/api/chat',
      '/api/notifications',
      '/api/profile',
      '/api/earnings',
      '/api/admin',
    ],
  })
);

// ── 404 ───────────────────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({
  message: 'Route not found.',
  code: 'ROUTE_NOT_FOUND',
}));

// ── Error Handler ─────────────────────────────────────────────────────────
app.use(errorHandler);

const startServer = async () => {
  await connectDB();
  const fbStatus = initFirebaseAdmin();
  if (!fbStatus.success) {
    console.warn('Firebase Admin is not initialized; Firebase-authenticated operations will fail closed.');
  } else {
    console.log('Firebase Admin initialized.');
  }
  app.set('io', attachSocketServer(httpServer, allowedOrigins));
  return httpServer.listen(PORT, () => {
    console.log(`RoadRescue AI backend listening on port ${PORT}.`);
  });
};

if (require.main === module) {
  startServer().catch((error) => {
    console.error('Backend startup failed:', error.name || 'UnknownError');
    process.exitCode = 1;
  });
}

module.exports = app;
module.exports.startServer = startServer;
module.exports.httpServer = httpServer;
