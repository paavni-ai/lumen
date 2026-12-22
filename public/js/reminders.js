// Browser reminder pop-ups (opt-in, per browser): while Lumen is open, the app's own in-app reminders (deadlines,
// exams) are also shown as system notifications. Nothing leaves this device: no push service, email or phone
// (those need approval under BRD OD-06). Each reminder pops up at most once per browser.
import { api } from './api.js';

const KEY = 'lumen.reminders.enabled', SEEN = 'lumen.reminders.seen';
export const supported = () => typeof window.Notification === 'function';
export const enabled = () => supported() && localStorage.getItem(KEY) === '1' && Notification.permission === 'granted';
export const permission = () => (supported() ? Notification.permission : 'unsupported');
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); } };
const save = (s) => localStorage.setItem(SEEN, JSON.stringify([...s].slice(-300)));

export async function enableReminders() {
  if (!supported()) return 'unsupported';
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (p === 'granted') {
    localStorage.setItem(KEY, '1');
    // do not flood: everything already unread counts as seen; only new reminders will pop up
    try { const d = await api.get('/api/notifications'); const s = seen(); for (const n of d.notifications) s.add(n.id); save(s); } catch {}
  }
  return p;
}
export function disableReminders() { localStorage.removeItem(KEY); }

// Show one pop-up. Desktop browsers let the page create it; Android Chrome refuses that and wants it shown through a
// service worker instead (public/sw.js, which does nothing else). Returns false if neither way works.
async function popUp(title, opts) {
  try { const note = new Notification(title, opts); note.onclick = () => { window.focus(); location.hash = '#/planner'; note.close(); }; return true; } catch {}
  try {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready;
    await reg.showNotification(title, opts); return true;
  } catch { return false; }
}

export async function checkReminders() {
  if (!enabled()) return 0;
  let d; try { d = await api.get('/api/notifications'); } catch { return 0; }
  const s = seen(); let shown = 0;
  for (const n of d.notifications) {
    if (n.read || s.has(n.id)) continue;
    s.add(n.id);
    if (shown >= 3) continue;   // never more than three at once
    if (await popUp(n.title || 'Lumen reminder', { body: n.body || '', tag: 'lumen-' + n.id })) shown++;
  }
  save(s);
  return shown;
}
let timer = null;
export function installReminders() {
  if (timer) return;
  checkReminders();
  timer = setInterval(checkReminders, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); });
}
