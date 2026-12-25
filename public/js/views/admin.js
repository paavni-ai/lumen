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
        h('div', { class: 'card' }, h('p', { class: 'muted small' }, 'Active AI provider'), h('div', { style: { marginTop: '10px' } }, h('span', { class: 'pill ' + (ai.configured ? 'info' : 'warn') }, ai.configured ? ai.label + ' (key present)' : 'Not configured')))),
      aiPanel(),
      h('div', { class: 'card', style: { overflowX: 'auto' } },
        h('table', { style: { width: '100%', borderCollapse: 'collapse', minWidth: '720px' } },
          h('tr', null, ['User', 'Joined', 'Subjects', 'Documents', 'Storage', ''].map((t) => h('th', { style: { textAlign: 'left', padding: '8px', fontSize: '.8rem', color: 'var(--muted)' } }, t))),
          users.map((u) => h('tr', { style: { borderTop: '1px solid var(--line)' } },
            h('td', { style: { padding: '10px 8px' } }, h('b', null, u.name), ' ', u.role === 'admin' ? h('span', { class: 'tag' }, 'admin') : null, u.disabled ? h('span', { class: 'pill bad' }, 'disabled') : null, h('div', { class: 'muted small' }, u.email)),
            h('td', { style: { padding: '8px' } }, fmtDate(u.created_at)), h('td', { style: { padding: '8px' } }, u.subjects), h('td', { style: { padding: '8px' } }, u.documents), h('td', { style: { padding: '8px' } }, fmtSize(u.storage_bytes)),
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

const STATE = { connected: ['good', 'Connected - verified'], unverified: ['warn', 'Key present, not yet tested'], error: ['bad', 'Last request failed'], no_key: ['', 'No API key'], disabled: ['', 'AI switched off (AI_ENABLED not set)'], invalid_provider: ['bad', 'Unknown provider'] };
function aiPanel() {
  const box = h('div', { class: 'card stack', style: { gap: '14px' } }, h('div', { class: 'spinner' }));
  async function paint() {
    let st;
    try { st = await api.get('/api/admin/ai'); } catch (e) { box.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
    const card = (p) => {
      const [c, l] = STATE[p.state] || ['', p.state];
      const btn = h('button', { class: 'btn sm ' + (p.key_present ? '' : 'ghost'), disabled: !p.key_present, title: p.key_present ? 'Sends one tiny real request' : 'Add the key first' }, p.key_present ? 'Test connection' : 'Needs key');
      btn.onclick = async () => {
        btn.disabled = true; btn.textContent = 'Testing...';
        try { const r = await api.post('/api/admin/ai/test', { provider: p.id }); toast(r.result.ok ? p.label + ' answered in ' + r.result.ms + ' ms (' + r.result.model + ').' : r.result.error, !r.result.ok); } catch (e) { toast(e.message, true); }
        paint();
      };
      return h('div', { class: 'card flat stack', style: { gap: '8px', borderLeft: p.selected ? '4px solid var(--accent)' : '4px solid transparent' } },
        h('div', { class: 'row between wrap' }, h('b', null, p.label), h('div', { class: 'row', style: { gap: '6px' } }, p.selected ? h('span', { class: 'pill info' }, 'Active') : h('span', { class: 'pill' }, 'Not active'), h('span', { class: 'pill ' + c }, l))),
        h('p', { class: 'small muted' }, 'Key variable: ' + p.key_var + ' (' + (p.key_present ? 'present' : 'missing') + '). Model: ' + p.model + ' (' + p.model_var + '). '
          + (p.models && p.models.length > 1 ? 'Fallbacks, in order: ' + p.models.slice(1).join(', ') + '. ' : '')
          + 'Images: ' + (p.capabilities.vision ? 'yes (' + p.vision_model + (p.vision_models && p.vision_models.length > 1 ? ', fallbacks: ' + p.vision_models.slice(1).join(', ') : '') + ')' : 'no') + '. Scanned PDFs: ' + (p.capabilities.pdf ? 'yes' : 'no') + '.'),
        p.last ? h('p', { class: 'small ' + (p.last.ok ? 'muted' : 'err') }, (p.last.ok ? 'Last success (' + p.last.kind + '): ' : 'Last failure (' + p.last.kind + '): ') + new Date(p.last.at).toLocaleString() + (p.last.ok ? ', ' + p.last.ms + ' ms, model reported: ' + p.last.model : ' - ' + p.last.error)) : h('p', { class: 'small muted' }, 'No request has been made with this provider since the server started, so it is not shown as connected.'),
        h('div', null, btn));
    };
    box.replaceChildren(h('div', null, h('h3', null, 'AI providers'), h('p', { class: 'muted small' }, 'A provider only shows as connected after a real request succeeds. Keys are read from the server .env file and never sent to the browser. ' + st.switch_help)), h('div', { class: 'grid g2' }, st.providers.map(card)));
  }
  paint();
  return box;
}
