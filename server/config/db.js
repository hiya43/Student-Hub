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
    console.error('[MongoDB] Connection error:', err.message);
  });
}

/**
 * Connect to persistent MongoDB configured via MONGODB_URI.
 * Never falls back silently to an in-memory database during normal runtime.
 */
async function connectDB(customUri) {
  const uri = (customUri || process.env.MONGODB_URI || '').trim();

  if (!uri) {
    const err = new Error(
      'MONGODB_URI is not configured. Please set MONGODB_URI in server/.env.'
    );
    console.error(`[MongoDB] Startup aborted: ${err.message}`);
    throw err;
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  attachConnectionListeners();

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
      maxPoolSize: 10,
    });
    console.log(`[MongoDB] Connected to ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    console.error('[MongoDB] Connection failed. Check Atlas network access, credentials and database availability.');
    throw new Error('MongoDB connection failed. Check server/.env and database availability.');
  }
}

function isDbReady() {
  return mongoose.connection.readyState === 1;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB, isDbReady };
