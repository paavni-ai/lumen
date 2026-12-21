// Pictures for notes and flashcards: choose a file, upload it to the learner's own account, get back { id, url }.
import { api } from './api.js';
import { toast } from './ui.js';

const MAX = 5 * 1024 * 1024;
// Opens the file chooser; resolves with the uploaded image, or null if nothing was chosen or it failed (a toast says why).
export function pickImage() {
  return new Promise((resolve) => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/png,image/jpeg,image/gif,image/webp'; input.className = 'sr-only'; input.setAttribute('aria-label', 'Choose a picture');
    input.dataset.picker = '1';
    document.body.append(input);
    const done = (v) => { input.remove(); resolve(v); };
    input.addEventListener('cancel', () => done(null));
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0]; if (!f) return done(null);
      if (f.size > MAX) { toast('That picture is too large (max 5 MB).', true); return done(null); }
      try { const r = await api.upload('/api/images', [f]); done(r.image); } catch (e) { toast(e.message, true); done(null); }
    });
    input.click();
  });
}
