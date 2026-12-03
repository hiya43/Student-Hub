const { spawn } = require('child_process');
const path = require('path');

console.log('========================================================');
console.log('  🚀 Starting Student Hub — Campus OS (Full Stack)');
console.log('========================================================');

const server = spawn('npm', ['--prefix', 'server', 'start'], {
  stdio: 'inherit',
  shell: true,
});

const client = spawn('npm', ['--prefix', 'client', 'run', 'dev'], {
  stdio: 'inherit',
  shell: true,
});

process.on('SIGINT', () => {
  server.kill('SIGINT');
  client.kill('SIGINT');
  process.exit(0);
});

process.on('exit', () => {
  server.kill();
  client.kill();
});
