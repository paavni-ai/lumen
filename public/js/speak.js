// Read aloud with the browser's built-in voice (no AI, nothing leaves the device). One thing speaks at a time.
import { h, icon } from './ui.js';
import { onLeave } from './state.js';

export const canSpeak = () => typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance === 'function';
let current = null;
export function stopSpeaking() { if (canSpeak()) window.speechSynthesis.cancel(); if (current) { current(); current = null; } }
// A toggle button. getText() is called when pressed, so it always reads what is on screen now.
export function readAloudButton(getText, label = 'Read aloud') {
  if (!canSpeak()) return null;
  const txt = h('span', null, label);
  const btn = h('button', { class: 'btn sm ghost readaloud', type: 'button', 'aria-pressed': 'false', onclick: () => {
    if (btn.getAttribute('aria-pressed') === 'true') { stopSpeaking(); return; }
    stopSpeaking();
    const text = String(getText() || '').replace(/\{\{(.+?)\}\}/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 8000);
    if (!text) return;
    const u = new SpeechSynthesisUtterance(text); u.lang = document.documentElement.lang || 'en'; u.rate = 0.95;
    const reset = () => { btn.setAttribute('aria-pressed', 'false'); txt.textContent = label; };
    u.onend = () => { reset(); if (current === reset) current = null; }; u.onerror = u.onend;
    current = reset; btn.setAttribute('aria-pressed', 'true'); txt.textContent = 'Stop reading';
    window.speechSynthesis.speak(u);
  } }, icon('mic', 14), txt);
  onLeave(stopSpeaking);
  return btn;
}
