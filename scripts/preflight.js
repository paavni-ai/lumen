// Before putting Lumen online: checks the things that are easy to forget. Run on the host, with its settings:
//   NODE_ENV=production TRUST_PROXY=1 LUMEN_DATA_DIR=/data npm run preflight
// Exits 1 if anything marked FAIL remains. It reads only; it changes nothing.
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const rows = [];
const add = (level, name, detail) => rows.push({ level, name, detail });

function check(env = process.env) {
  rows.length = 0;
  const [maj, min] = process.versions.node.split('.').map(Number);
  add(maj > 22 || (maj === 22 && min >= 5) ? 'PASS' : 'FAIL', 'Node.js 22.5 or newer', 'this is ' + process.versions.node);

  const privacy = fs.readFileSync(path.join(root, 'public', 'privacy.html'), 'utf8');
  add(/to be filled in before launch/.test(privacy) ? 'FAIL' : 'PASS', 'Privacy notice names who runs Lumen and how to contact them', 'public/privacy.html still has the placeholder for the operator name and contact email');

  add(env.NODE_ENV === 'production' ? 'PASS' : 'FAIL', 'NODE_ENV=production', 'without it, sign-in cookies are not marked secure-only');

  let proxy = null, proxyErr = '';
  try { const v = (env.TRUST_PROXY || '').trim(); if (/^(true|\*|all)$/i.test(v)) throw new Error('"' + v + '" would let any visitor fake their address'); proxy = v; } catch (e) { proxyErr = e.message; }
  add(proxyErr ? 'FAIL' : proxy ? 'PASS' : 'WARN', 'TRUST_PROXY is set for the host', proxyErr || 'not set: fine on your own computer, but behind a host\'s proxy every visitor would share one sign-up and login limit. Most hosts need TRUST_PROXY=1');

  const cloud = env.VERCEL === '1' || env.LUMEN_STORAGE === 'vercel-blob';
  if (cloud) {
    const configured = Boolean(env.BLOB_READ_WRITE_TOKEN?.trim());
    add(configured ? 'PASS' : 'FAIL', 'The host keeps data between restarts',
      configured ? 'Verify the private store using /healthz.' : 'Vercel has no permanent disk. Connect a private Blob store and redeploy.');
    add('TODO', 'Private storage backup', 'Use the separate runner described in docs/cloud-recovery.md.');
  } else {
    const dir = env.LUMEN_DATA_DIR || path.join(root, 'data');
    let writable = false; try { fs.accessSync(fs.existsSync(dir) ? dir : path.dirname(dir), fs.constants.W_OK); writable = true; } catch {}   // looks only: never creates the folder
    add(writable ? 'PASS' : 'FAIL', 'Data folder can be written', dir);
    add(env.LUMEN_DATA_DIR ? 'PASS' : 'WARN', 'LUMEN_DATA_DIR points at a disk that survives a redeploy', 'not set: data would live inside the app folder, which most hosts wipe on every deploy');

    const temp = env.LUMEN_STORAGE === 'persistent' ? null : env.VERCEL ? 'Vercel' : env.NETLIFY ? 'Netlify' : env.AWS_LAMBDA_FUNCTION_NAME ? 'AWS Lambda' : null;
    add(temp ? 'FAIL' : 'PASS', 'The host keeps data between restarts', temp + ' has no permanent disk: every account would be lost within minutes. Use a host with a persistent disk (docs/DEPLOY.md)');

    const backups = path.join(root, 'backups'); let n = 0; try { n = fs.readdirSync(backups).length; } catch {}
    add(n ? 'PASS' : 'WARN', 'A backup routine exists', 'no backups yet in ' + backups + '. Schedule: npm run backup -- --prune-days 30 (daily)');
  }
  add(env.AI_ENABLED === '1' ? 'WARN' : 'PASS', 'AI is off', 'AI_ENABLED=1 is set; Lumen needs no AI and no feature uses it');

  add('TODO', 'Launch policy reviewed by someone qualified in privacy law', 'docs/launch-policy.md is an adopted draft; the points marked "Check" depend on current law');
  add('TODO', 'An admin account exists (password resets are done by an admin)', 'npm run create-admin');
  return rows.slice();
}
module.exports = { check };
if (require.main === module) {
  const out = check();
  const w = Math.max(...out.map((r) => r.name.length));
  for (const r of out) console.log(r.level.padEnd(5) + ' ' + r.name.padEnd(w) + (r.level === 'PASS' ? '' : '   ' + r.detail));
  const fails = out.filter((r) => r.level === 'FAIL').length;
  console.log('\n' + (fails ? fails + ' thing(s) must be fixed before going online.' : 'Nothing blocking. Read the WARN and TODO lines before going online.'));
  process.exit(fails ? 1 : 0);
}
