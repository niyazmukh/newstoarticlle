#!/usr/bin/env node
// Start server helper: load dotenv, build constants with esbuild in-process,
// then require the server so that process.env is available to runtime code.
try {
  console.log('[start-server] Loading environment from .env.local (if present)');
  require('dotenv').config({ path: '.env.local' });
} catch (e) {
  // ignore
}

const path = require('path');
const fs = require('fs');
const { execSync, spawn } = require('node:child_process');

console.log('[start-server] Compiling TypeScript server (tsconfig.server.json)...');
execSync('npx tsc -p tsconfig.server.json', {
  stdio: 'inherit',
});

const distDir = path.join(process.cwd(), 'dist', 'server');
const distEntry = path.join(distDir, 'index.js');

try {
  fs.writeFileSync(path.join(distDir, 'package.json'), JSON.stringify({ type: 'commonjs' }), 'utf8');
} catch (error) {
  console.warn('[start-server] Unable to write dist/server/package.json:', error);
}

console.log(`[start-server] Starting server (${distEntry})...`);
const child = spawn(process.execPath, [distEntry], {
  stdio: 'inherit',
  env: process.env,
});

child.on('close', (code, signal) => {
  if (signal) {
    console.log(`[start-server] Server process terminated with signal ${signal}`);
    process.exit(1);
    return;
  }
  process.exit(code ?? 0);
});

child.on('error', (error) => {
  console.error('[start-server] Failed to launch server:', error);
  process.exit(1);
});
