import { unfinishedMocks, packProgress } from './mock-progress.js';
import { h, api, live, section, subjectName, field, act, query } from '../kit.js';

export function mockTab(subject) {
  const path = '/api/subjects/' + subject;
  return live(() => api.get(path + '/mock-exams'), ({ packs }) => {
    const params = query();
    const name = subjectName(subject);
    const fromSession = params.session === '1';
    const sessionHint = fromSession ? h('div', { class: 'callout info' },
      h('b', null, 'Today’s session · ' + params.topic),
      h('p', null, 'Answer a question on this topic and finish marking the mock to complete this step. A blank answer won’t count.'),
      h('a', { href: '#/session' }, 'Back to session')) : null;
    const report = h('div', { class: 'mock-report-wrap' });
    const suggested = packs.find(p => p.key === params.pack) ||
      packs.find(p => name.toLowerCase().includes(p.key)) ||
      packs.find(p => p.progress.recent.length || p.progress.unfinished.length) || packs[0];
    const pack = h('select', { 'aria-label': 'Mock pack' }, packs.map(p =>
      h('option', { value: p.key, selected: p.key === suggested.key }, p.name)));
    const focus = h('select', { 'aria-label': 'Priority topic' });
    const info = h('p', { class: 'callout', 'aria-live': 'polite' });
    function update() {
      const p = packs.find(x => x.key === pack.value);
      report.replaceChildren(packProgress(p, subject));
      focus.replaceChildren(h('option', { value: '' }, 'Automatic'), ...p.topics.map(t => h('option', { value: t }, t)));
    }
    function describe(p) {
      info.textContent = p.count + ' questions · ' + p.topics.length + ' topics. ' +
        (p.focus.length ? 'Missed marks, open mistakes or lower mastery suggest ' + p.focus.slice(0, 3).join(', ') + (p.focus.length > 3 ? ' and ' + (p.focus.length - 3) + ' more.' : '.') :
          'No weak topics matched this pack yet.');
    }
    update();
    if ([...focus.options].some(o => o.value === params.topic)) focus.value = params.topic;
    const count = h('input', { type: 'number', min: 1, max: 30, value: params.count === '1' ? 1 : 5, required: true, 'aria-label': 'Question count' });
    const time = h('input', { type: 'number', min: 1, max: 360, placeholder: 'Untimed', 'aria-label': 'Minutes' });
    const style = h('select', { 'aria-label': 'Practice style' },
      h('option', { value: 'adaptive' }, 'Adaptive practice'),
      h('option', { value: 'mixed' }, 'Mixed practice'),
      h('option', { value: 'fresh' }, 'Fresh sources only'),
      suggested.presets?.length ? h('option', { value: 'full' }, 'Full practice exam') : null);
    if (params.style === 'full' && suggested.presets?.length) style.value = 'full';
    let custom = null;
    if (params.style === 'mixed') style.value = 'mixed';
    if (params.style === 'fresh' || (!params.style && params.count === '1' && focus.value && suggested.byTopic[focus.value].fresh)) style.value = 'fresh';
    const preview = h('div', { class: 'mock-preview', 'aria-live': 'polite' });
    function previewSet() {
      const p = packs.find(x => x.key === pack.value);
      describe(p);
      const preset = p.presets?.find(x=>x.key==='full');
      if (style.value === 'full' && preset) {
        if (!custom) custom = { count:count.value, time:time.value, topic:focus.value, pack:pack.value };
        count.value = preset.count;
        time.value = preset.duration_min;
        focus.value = '';
        focus.disabled = count.disabled = time.disabled = true;
        count.setCustomValidity('');
        preview.replaceChildren(h('b',null,p.name + ' · ' + preset.name),
          h('p',null,preset.count+' questions · '+preset.duration_min+' minutes · topic labels hidden'),
          h('p',{class:'small'},'The clock starts when you select Start mock. Closing the tab does not pause it. This is original practice material, not an official paper.'));
        return;
      }
      if (custom) {
        count.value = custom.count;
        time.value = custom.time;
        if (pack.value === custom.pack) focus.value = custom.topic;
        focus.disabled = count.disabled = time.disabled = false;
        custom = null;
      }
      const topic = focus.value;
      const pool = topic ? p.byTopic[topic] : p.capacity;
      const unit = { methods: 'problem family', biology: 'data set', english: 'passage' }[p.key] || 'scenario';
      const scope = { methods: 'Methods calculations', biology: 'Biology data and ecology', english: 'Literary Studies close reading' }[p.key] || p.name + ' calculations';
      const n = Number(count.value);
      const fresh = style.value === 'fresh';
      const blocked = fresh && n > pool.fresh;
      const fit = fresh ? pool.fresh : pool.total;
      const copy = {
        adaptive: topic ? 'Your topic comes first. Other topics fill any remaining places.' : 'Prioritises less-used questions and topics where you missed marks.',
        mixed: 'Spreads practice across topics. Topic labels appear after submission.',
        fresh: 'Skips sources in this subject’s saved attempts, including unfinished work.' +
          (topic ? ' Every question will be on ' + topic + '.' : '')
      };
      count.setCustomValidity(blocked ? 'Choose fewer questions or another practice style.' : '');
      preview.replaceChildren(h('b', null, scope),
        h('p', null, copy[style.value]),
        h('p', { class: 'small' }, 'One question per ' + unit + '. ' +
          (topic || 'Whole pack') + ' · ' + pool.fresh + ' of ' + pool.total + ' sources unused.'));
      if (blocked && !fit) {
        preview.append(h('p', null, 'No unused sources left here. Try another topic or switch to adaptive practice.'));
      } else if (n > fit && style.value !== 'mixed') {
        preview.append(h('button', { type: 'button', class: 'btn soft sm', onclick: () => {
          count.value = fit;
          previewSet();
          count.focus();
        } }, 'Use ' + fit + ' question' + (fit === 1 ? '' : 's') + (topic ? ' on this topic' : '')));
      }
    }
    pack.onchange = () => { update(); previewSet(); };
    focus.onchange = style.onchange = count.oninput = previewSet;
    previewSet();
    const start = h('button', { type: 'submit', class: 'btn' }, 'Start mock');
    const form = h('form', { class: 'mock-builder stack', onsubmit: e => {
      e.preventDefault();
      act(start, async () => {
        const r = await api.post(path + '/attempts', {
          mock: style.value === 'full' ? { pack:pack.value, preset:'full' } : { pack: pack.value, style: style.value, topic: focus.value, count: Number(count.value) },
          mode: time.value ? 'timed' : 'untimed', duration_min: Number(time.value)
        });
        location.hash = '#/exams/attempt/' + r.attempt.id + (fromSession ? '?session=1' : '');
      });
    } },
    h('p', null, 'Results will count towards ', h('b', null, name), '. Choose a matching pack. Each set uses one question per passage or problem family.'),
    h('div', { class: 'mock-grid' }, field('Mock pack', pack), field('Practice style', style), field('Priority topic', focus),
      field('Questions (1–30)', count), field('Minutes (optional)', time)),
    preview, info,
    h('p', { class: 'small muted' }, 'Give numeric answers to six decimal places if needed. Mark written work one point at a time after submitting.'),
    start);
    return h('div', { class: 'stack mock-workspace' }, sessionHint,
      !fromSession ? unfinishedMocks(packs, subject, previewSet) : null,
      section('Build a mock exam', form),
      fromSession ? unfinishedMocks(packs, subject, previewSet) : null, report);
  });
}
