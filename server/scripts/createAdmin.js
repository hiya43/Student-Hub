const path = require('path');
const fs = require('fs');
const readline = require('readline');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath, override: false });
}

if (process.env.DNS_SERVERS && process.env.DNS_SERVERS.trim()) {
  const servers = process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean);
  if (servers.length > 0) require('dns').setServers(servers);
}

const bcrypt = require('bcryptjs');
const { ensureEnvConfig } = require('../utils/ensureEnv');
const { connectDB, disconnectDB } = require('../config/db');
const { User, AuditLog } = require('../models');

function askQuestion(rl, query) {
  return new Promise((resolve) => rl.question(query, resolve));
}

function askHiddenPassword(query) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(query);

    if (!stdin.isTTY) {
      const rl = readline.createInterface({ input: stdin, output: stdout });
      rl.question('', (ans) => {
        rl.close();
        resolve(ans);
      });
      return;
    }

    stdin.resume();
    stdin.setRawMode(true);
    let password = '';

    const onData = (char) => {
      const ch = char.toString('utf8');
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(password);
      } else if (ch === '\u0003') {
        stdin.setRawMode(false);
        process.exit(1);
      } else if (ch === '\u007f' || ch === '\b') {
        if (password.length > 0) {
          password = password.slice(0, -1);
          stdout.write('\b \b');
        }
      } else {
        password += ch;
        stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

async function createAdmin() {
  ensureEnvConfig();
  await connectDB();

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log('\n=== Student Hub Secure Administrator Setup ===\n');
    const rawEmail = (await askQuestion(rl, 'Administrator Email: ')).trim().toLowerCase();
    const rawName = (await askQuestion(rl, 'Administrator Name: ')).trim();
    const rawUsername = (await askQuestion(rl, 'Administrator Username (optional): ')).trim().toLowerCase();
    rl.close();

    const password = await askHiddenPassword('Administrator Password (min 8 chars): ');

    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      console.error('Error: A valid email address is required.');
      process.exit(1);
    }

    if (!rawName) {
      console.error('Error: Administrator name is required.');
      process.exit(1);
    }

    if (!password || password.length < 8) {
      console.error('Error: Administrator password must be at least 8 characters long.');
      process.exit(1);
    }

    const username =
      rawUsername ||
      rawEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_') + '_admin';

    const passwordHash = await bcrypt.hash(password, 12);

    let existing = await User.findOne({ email: rawEmail });
    if (existing) {
      existing.role = 'admin';
      existing.passwordHash = passwordHash;
      existing.name = rawName;
      existing.suspended = false;
      await existing.save();

      await AuditLog.create({
        actor: existing._id,
        action: 'PROMOTE_ADMIN_CLI',
        targetType: 'user',
        targetId: existing._id,
        details: { email: rawEmail },
        timestamp: new Date(),
      });

      console.log(`\n✅ Existing account (${rawEmail}) securely updated with administrator privileges.`);
    } else {
      const newAdmin = await User.create({
        email: rawEmail,
        passwordHash,
        name: rawName,
        username,
        role: 'admin',
        department: 'Administration',
      });

      await AuditLog.create({
        actor: newAdmin._id,
        action: 'CREATE_ADMIN_CLI',
        targetType: 'user',
        targetId: newAdmin._id,
        details: { email: rawEmail, username },
        timestamp: new Date(),
      });

      console.log(`\n✅ Administrator account created successfully for ${rawEmail} (@${username}).`);
    }
  } catch (err) {
    console.error('[Admin Creator] Error:', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
}

createAdmin();
