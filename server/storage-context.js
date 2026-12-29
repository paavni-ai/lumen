// A Vercel request gets an isolated SQLite connection and scratch directory.
// Standalone servers keep using their single local database.
const { AsyncLocalStorage } = require('node:async_hooks');
const requests = new AsyncLocalStorage();
const vercel = process.env.VERCEL === '1';
const enabled = !process.env.NODE_TEST_CONTEXT && (vercel || process.env.LUMEN_STORAGE === 'vercel-blob');
const needsSetup = enabled && !process.env.BLOB_READ_WRITE_TOKEN?.trim();
// Keep the public site available during initial Vercel setup, but never
// substitute a short-lived local accounts database for the private store.
if (needsSetup && !vercel) {
  throw new Error('Missing private Vercel storage credentials');
}
module.exports = { requests, enabled, needsSetup };
