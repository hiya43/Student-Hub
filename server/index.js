require('dns').setServers(['8.8.8.8', '1.1.1.1']);
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { ensureEnvConfig } = require('./utils/ensureEnv');
const { connectDB, disconnectDB } = require('./config/db');

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    ensureEnvConfig();
    const app = require('./app');
    await connectDB();

    const server = app.listen(PORT, () => {
      console.log(`\n=================================================`);
      console.log(`  Student Hub API Server — Campus OS`);
      console.log(`  Server listening on http://localhost:${PORT}`);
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
