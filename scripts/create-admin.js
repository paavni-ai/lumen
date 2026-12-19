// Usage: node scripts/create-admin.js <email> <name> [password]
// If no password is given, a random one is generated and printed once.
const crypto = require('crypto');
const { get, run } = require('../server/db');
const { hashPassword } = require('../server/auth');
const [email, name, pw] = process.argv.slice(2);
if (!email || !name) { console.error('Usage: node scripts/create-admin.js <email> <name> [password]'); process.exit(1); }
const password = pw || crypto.randomBytes(9).toString('base64url');
if (password.length < 8) { console.error('Password must be at least 8 characters.'); process.exit(1); }
const existing = get('SELECT id FROM users WHERE email=?', email.toLowerCase());
if (existing) { run("UPDATE users SET role='admin', disabled=0, password_hash=? WHERE id=?", hashPassword(password), existing.id); }
else { const r = run("INSERT INTO users (email, name, password_hash, role) VALUES (?,?,?, 'admin')", email.toLowerCase(), name, hashPassword(password)); run('INSERT INTO profiles (user_id, onboarded) VALUES (?, 1)', r.lastInsertRowid); }
console.log('Admin ready.\nEmail: ' + email.toLowerCase() + '\nPassword: ' + password);
