const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Ensures JWT_SECRET exists and is persisted in server/.env during local initial setup
 * so sessions remain valid across restarts without hardcoding a static secret in source code.
 */
function ensureEnvConfig() {
  const envPath = path.join(__dirname, '..', '.env');
  const examplePath = path.join(__dirname, '..', '.env.example');

  if (process.env.NODE_ENV === 'test') {
    if (!process.env.JWT_SECRET) {
      process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
    }
    return;
  }

  // Create .env from .env.example if missing
  if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
    fs.copyFileSync(examplePath, envPath);
    require('dotenv').config({ path: envPath });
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
      console.log('[Setup] Generated and persisted a secure JWT_SECRET in server/.env');
    }
  }

  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    console.error('\n[Config Error] MONGODB_URI is missing in server/.env!');
    console.error('Please set MONGODB_URI=mongodb://127.0.0.1:27017/student_hub (or MongoDB Atlas URI) in server/.env.\n');
    throw new Error('Missing required environment variable: MONGODB_URI');
  }
}

module.exports = { ensureEnvConfig };
