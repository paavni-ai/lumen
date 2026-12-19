import { h, icon, field, modal, toast, confirmDialog, fmtDate, fmtSize } from '../ui.js';
import { api } from '../api.js';
import { S } from '../state.js';

export async function adminView() {
  const root = h('div', { class: 'view stack', style: { gap: '22px' } });
  async function load() {
    const { users, ai } = await api.get('/api/admin/users');
    const students = users.filter((u) => u.role !== 'admin');
    const bytes = users.reduce((n, u) => n + u.storage_bytes, 0);
    root.replaceChildren(
      h('div', null, h('h1', null, 'Administration'), h('p', { class: 'muted' }, 'Manage accounts. Admins cannot see students\' documents, notes or conversations.')),
      h('div', { class: 'grid g3' },
        h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'Students'), h('div', { class: 'stat' }, students.length)),
        h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'Total uploads'), h('div', { class: 'stat' }, fmtSize(bytes))),
        h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'AI connection'), h('div', { style: { marginTop: '10px' } }, h('span', { class: 'pill ' + (ai.configured ? 'good' : 'warn') }, ai.configured ? 'Connected' : 'Not configured')))),
      h('div', { class: 'card', style: { overflowX: 'auto' } },
        h('table', { style: { width: '100%', borderCollapse: 'collapse', minWidth: '720px' } },
          h('tr', null, ['User', 'Joined', 'Subjects', 'Documents', 'Storage', 'Tutor msgs', ''].map((t) => h('th', { style: { textAlign: 'left', padding: '8px', fontSize: '.8rem', color: 'var(--muted)' } }, t))),
          users.map((u) => h('tr', { style: { borderTop: '1px solid var(--line)' } },
            h('td', { style: { padding: '10px 8px' } }, h('b', null, u.name), ' ', u.role === 'admin' ? h('span', { class: 'tag' }, 'admin') : null, u.disabled ? h('span', { class: 'pill bad' }, 'disabled') : null, h('div', { class: 'muted small' }, u.email)),
            h('td', { style: { padding: '8px' } }, fmtDate(u.created_at)), h('td', { style: { padding: '8px' } }, u.subjects), h('td', { style: { padding: '8px' } }, u.documents), h('td', { style: { padding: '8px' } }, fmtSize(u.storage_bytes)), h('td', { style: { padding: '8px' } }, u.tutor_messages),
            h('td', { style: { padding: '8px', textAlign: 'right', whiteSpace: 'nowrap' } }, u.id === S.user.id ? h('span', { class: 'muted small' }, 'you') : [
              h('button', { class: 'btn ghost sm', onclick: async () => { try { await api.post('/api/admin/users/' + u.id + (u.disabled ? '/enable' : '/disable')); toast(u.disabled ? 'Account enabled.' : 'Account disabled and signed out.'); load(); } catch (e) { toast(e.message, true); } } }, u.disabled ? 'Enable' : 'Disable'), ' ',
              h('button', { class: 'btn ghost sm', onclick: () => resetModal(u) }, 'Reset password'), ' ',
              u.role === 'admin' ? null : h('button', { class: 'btn ghost sm', onclick: async () => {
                if (!(await confirmDialog('Delete ' + u.name + '?', 'This permanently deletes the account and all of their subjects, documents, conversations and goals. This cannot be undone.'))) return;
                try { await api.del('/api/admin/users/' + u.id); toast('Account deleted.'); load(); } catch (e) { toast(e.message, true); }
              } }, 'Delete')]))))));
  }
  function resetModal(u) {
    const pw = h('input', { type: 'text', autocomplete: 'off', placeholder: 'At least 8 characters' }); const err = h('div', { class: 'err', role: 'alert' });
    const go = h('button', { class: 'btn', onclick: async () => { err.textContent = ''; try { await api.post('/api/admin/users/' + u.id + '/reset-password', { password: pw.value }); close(); toast('Password reset. Share it with ' + u.name + ' securely.'); } catch (e) { err.textContent = e.message; } } }, 'Set password');
    const close = modal('Reset password for ' + u.name, h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'They will be signed out everywhere and can change it in Settings.'), field('Temporary password', pw), err, go));
  }
  await load();
  return root;
}
