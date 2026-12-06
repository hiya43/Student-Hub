if (process.env.NODE_ENV !== 'production') {
    require('dns').setServers(['8.8.8.8', '1.1.1.1']);
}
const path = require('path');
const fs = require('fs');

// Load local server/.env without overriding platform-provided env vars (e.g. Render)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath, override: false });
}

// Optional local DNS override only when explicitly configured via DNS_SERVERS
if (process.env.DNS_SERVERS && process.env.DNS_SERVERS.trim()) {
  const servers = process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean);
  if (servers.length > 0) {
    require('dns').setServers(servers);
  }
}

const { ensureEnvConfig } = require('./utils/ensureEnv');
const { connectDB, disconnectDB } = require('./config/db');
const { recoverInterruptedGenerations } = require('./controllers/chatController');

const PORT = parseInt(process.env.PORT, 10) || 5000;
const HOST = process.env.HOST || '0.0.0.0';

async function startServer() {
  try {
    ensureEnvConfig();
    const app = require('./app');
    await connectDB();
    await recoverInterruptedGenerations().catch((err) => {
      console.warn('[Startup] Chat recovery warning:', err.message);
    });

    const server = app.listen(PORT, HOST, () => {
      console.log(`\n=================================================`);
      console.log(`  Student Hub API Server — Campus OS`);
      console.log(`  Server listening on http://${HOST}:${PORT}`);
      console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`=================================================\n`);
    });

    const shutdown = async (signal) => {
      console.log(`\n[Server] ${signal} received. Shutting down gracefully...`);
      server.close(async () => {
        try {
          await disconnectDB();
        } catch {}
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 5000).unref();
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('\n❌ Fatal: Backend startup aborted:', err.message);
    process.exit(1);
  }
}

startServer();
