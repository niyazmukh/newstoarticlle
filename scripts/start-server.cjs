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
const esbuild = require('esbuild');

console.log('[start-server] Building runtime constants with esbuild...');
esbuild.buildSync({
  entryPoints: [path.join(process.cwd(), 'constants.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: path.join(process.cwd(), 'server', 'constants.cjs'),
  logLevel: 'silent'
});

console.log('[start-server] Starting server (server.cjs)...');
// Require the server; server.cjs will run the app.
require(path.join(process.cwd(), 'server.cjs'));
