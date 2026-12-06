const mongoose = require('mongoose');

let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('disconnected', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[MongoDB] Connection lost. Mongoose will attempt automatic reconnection.');
    }
  });

  mongoose.connection.on('reconnected', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.log('[MongoDB] Reconnected to database.');
    }
  });

  mongoose.connection.on('error', (err) => {
    // Log sanitized error message only (never log URI or credentials)
    console.error('[MongoDB] Connection error:', sanitizeMongoError(err));
  });
}

function sanitizeMongoError(err) {
  if (!err) return 'Unknown database error';
  const msg = String(err.message || err);
  return msg.replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://<redacted>@');
}

function classifyAtlasFailure(err) {
  const msg = String(err?.message || '');
  const reasonStr = err?.reason?.servers
    ? [...err.reason.servers.values()].map((s) => s.error?.message || '').join(' ')
    : '';
  const combined = `${msg} ${reasonStr}`.toLowerCase();

  if (combined.includes('querysrv') || combined.includes('enotfound') || combined.includes('ebadname')) {
    return 'DNS SRV resolution failed for MongoDB Atlas. Check MONGODB_URI hostname or local DNS settings.';
  }
  if (combined.includes('ssl alert number 80') || combined.includes('tlsv1 alert internal error') || combined.includes('whitelist')) {
    return 'MongoDB Atlas rejected the connection (TLS/IP Access List). Ensure the current IP or Render outbound IP range is allowed in Atlas Network Access and the cluster is active.';
  }
  if (combined.includes('authentication failed') || combined.includes('bad auth')) {
    return 'MongoDB Atlas authentication failed. Verify database username, URL-encoded password, and user permissions.';
  }
  return 'MongoDB connection failed. Check Atlas network access, credentials, and database availability.';
}

/**
 * Connect to persistent MongoDB configured via MONGODB_URI with bounded startup retries.
 * Never falls back silently to an in-memory or temporary database during normal runtime.
 */
async function connectDB(customUri) {
  const uri = (customUri || process.env.MONGODB_URI || '').trim();

  if (!uri) {
    const err = new Error(
      'MONGODB_URI is not configured. Please set MONGODB_URI in environment variables or server/.env.'
    );
    console.error(`[MongoDB] Startup aborted: ${err.message}`);
    throw err;
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  attachConnectionListeners();

  const isTest = process.env.NODE_ENV === 'test';
  const maxAttempts = isTest ? 1 : Math.min(5, Math.max(1, parseInt(process.env.MONGODB_CONNECT_RETRIES, 10) || 3));
  const serverSelectionTimeoutMS = Math.max(
    3000,
    parseInt(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS, 10) || (isTest ? 5000 : 10000)
  );
  const maxPoolSize = Math.min(20, Math.max(2, parseInt(process.env.MONGODB_MAX_POOL_SIZE, 10) || 10));

  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS,
        connectTimeoutMS: serverSelectionTimeoutMS,
        socketTimeoutMS: 45000,
        maxPoolSize,
        minPoolSize: isTest ? 1 : 1,
        retryWrites: true,
      });
      console.log(`[MongoDB] Connected to ${conn.connection.host}/${conn.connection.name}`);
      return conn;
    } catch (err) {
      lastErr = err;
      const hint = classifyAtlasFailure(err);
      console.error(`[MongoDB] Attempt ${attempt}/${maxAttempts} failed: ${hint}`);
      if (attempt < maxAttempts) {
        const delayMs = Math.min(8000, 1000 * Math.pow(2, attempt - 1));
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  throw new Error(classifyAtlasFailure(lastErr));
}

function isDbReady() {
  return mongoose.connection.readyState === 1;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB, isDbReady, sanitizeMongoError };
