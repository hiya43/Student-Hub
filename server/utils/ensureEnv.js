const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Validates required environment variables.
 * In production, JWT_SECRET and MONGODB_URI must be explicitly configured and stable across restarts.
 * In local development, ensures server/.env exists and generates/persists a local JWT_SECRET once if blank.
 */
function ensureEnvConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';

  if (nodeEnv === 'test') {
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
    }
    return;
  }

  if (nodeEnv === 'production') {
    if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
      throw new Error('Missing required production environment variable: MONGODB_URI');
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
      throw new Error(
        'Missing or weak production JWT_SECRET. Set a stable random secret (at least 32 characters) in Render environment variables.'
      );
    }
    const aiProvider = (process.env.AI_PROVIDER || 'groq').toLowerCase();
    if (aiProvider === 'groq' && (!process.env.GROQ_API_KEY || !process.env.GROQ_API_KEY.trim())) {
      console.warn(
        '[Config Warning] GROQ_API_KEY is not set. AI Assistant endpoints will report unavailable while all other features continue operating.'
      );
    }
    return;
  }

  // Local development convenience
  const envPath = path.join(__dirname, '..', '.env');
  const examplePath = path.join(__dirname, '..', '.env.example');

  if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
    fs.copyFileSync(examplePath, envPath);
    require('dotenv').config({ path: envPath, override: false });
  }

  if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
    const generatedSecret = crypto.randomBytes(48).toString('hex');
    process.env.JWT_SECRET = generatedSecret;

    if (fs.existsSync(envPath)) {
      let content = fs.readFileSync(envPath, 'utf-8');
      if (/^JWT_SECRET=.*$/m.test(content)) {
        content = content.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${generatedSecret}`);
      } else {
        content += `\nJWT_SECRET=${generatedSecret}\n`;
      }
      fs.writeFileSync(envPath, content, 'utf-8');
      console.log('[Setup] Generated and persisted a local JWT_SECRET in server/.env');
    }
  }

  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    console.error('\n[Config Error] MONGODB_URI is missing in server/.env!');
    console.error('Please set MONGODB_URI to your MongoDB Atlas connection string in server/.env.\n');
    throw new Error('Missing required environment variable: MONGODB_URI');
  }
}

module.exports = { ensureEnvConfig };
