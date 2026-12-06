const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');

const { apiLimiter } = require('./middleware/rateLimiter');
const { noSqlSanitizer, csrfProtection } = require('./middleware/security');
const { isDbReady } = require('./config/db');
const { getAiConfig } = require('./services/aiService');

// Import routes
const authRoutes = require('./routes/auth');
const postRoutes = require('./routes/posts');
const directoryRoutes = require('./routes/directory');
const messageRoutes = require('./routes/messages');
const marketplaceRoutes = require('./routes/marketplace');
const notificationRoutes = require('./routes/notifications');
const chatRoutes = require('./routes/chat');
const adminRoutes = require('./routes/admin');
const imageRoutes = require('./routes/images');

const app = express();

// Trust reverse proxy (Render / HTTPS load balancer)
app.set('trust proxy', 1);

// Security headers (relaxed CSP img-src for GridFS/blob previews while preserving XSS protection)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
      },
    },
  })
);

function getAllowedOrigins() {
  const origins = [];
  if (process.env.CLIENT_URL) origins.push(process.env.CLIENT_URL.replace(/\/+$/, ''));
  if (process.env.RENDER_EXTERNAL_URL) origins.push(process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, ''));
  return origins;
}

// CORS configuration (supports same-origin production hosting and local Vite dev)
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const allowed = getAllowedOrigins();
      if (
        allowed.includes(origin.replace(/\/+$/, '')) ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:')
      ) {
        return callback(null, true);
      }
      return callback(new Error('CORS origin not allowed'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Sanitize inputs against NoSQL injection & enforce CSRF protection
app.use(noSqlSanitizer);
app.use('/api', csrfProtection);
app.use('/api', apiLimiter);

// Optional legacy local uploads serving in development only (production uses MongoDB GridFS exclusively)
if (process.env.NODE_ENV !== 'production') {
  const uploadDir = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, 'uploads'));
  if (fs.existsSync(uploadDir)) {
    app.use('/uploads', express.static(uploadDir));
  }
}

// Health & readiness check (never exposes credentials)
app.get('/api/health', (req, res) => {
  const dbReady = isDbReady();
  const aiConfig = getAiConfig();
  return res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'degraded',
    database: dbReady ? 'connected' : 'disconnected',
    storage: 'gridfs',
    aiProvider: aiConfig.provider,
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/directory', directoryRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/images', imageRoutes);

// Explicit JSON 404 for unknown API endpoints (never return index.html for API routes)
app.use('/api', (req, res) => {
  res.status(404).json({ error: `Not found: ${req.method} ${req.originalUrl}` });
});

// Serve compiled React frontend (client/dist) in production or when built
const clientDistDir = path.resolve(__dirname, '..', 'client', 'dist');
const clientIndexPath = path.join(clientDistDir, 'index.html');
if (process.env.NODE_ENV !== 'test' && process.env.SERVE_CLIENT !== 'false' && fs.existsSync(clientIndexPath)) {
  app.use(
    '/assets',
    express.static(path.join(clientDistDir, 'assets'), {
      maxAge: '1y',
      immutable: true,
    })
  );
  app.use(
    express.static(clientDistDir, {
      index: false,
      maxAge: '1h',
    })
  );

  // React Router SPA fallback for nested frontend routes
  app.get('*', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(clientIndexPath);
  });
} else {
  app.use((req, res) => {
    res.status(404).json({ error: `Not found: ${req.method} ${req.originalUrl}` });
  });
}

// Centralized error handler
app.use((err, req, res, next) => {
  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Uploaded file exceeds the maximum allowed size.' });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: 'Too many files uploaded in one request.' });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }

  if (err.message && err.message.includes('Invalid image')) {
    return res.status(400).json({ error: err.message });
  }

  if (err.message === 'CORS origin not allowed') {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }

  console.error('[Unhandled Error]', err.message);
  const statusCode = err.statusCode || 500;
  const message =
    process.env.NODE_ENV === 'production' && statusCode === 500
      ? 'Internal server error occurred.'
      : err.message || 'An unexpected error occurred.';

  return res.status(statusCode).json({ error: message });
});

module.exports = app;
