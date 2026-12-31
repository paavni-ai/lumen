const { run } = require('./e2e_lib');

run('arcade', async t => {
  const p = await t.page({ width: 1280, height: 900 }, { reducedMotion: 'reduce', bypassCSP: !!process.env.AXE_PATH });
  p.setDefaultTimeout(6000);
  const view = p.locator('.arcade-view');
  const button = name => view.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const deck = name => view.getByRole('combobox', { name: 'Deck', exact: true }).selectOption(name);
  const fits = async name => {
    t.check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.arcade-view, .arcade-view *')].filter(e => e.offsetWidth).every(e => e.getBoundingClientRect().right <= innerWidth + 1)), name + ' fits at 320px');
  };
  async function axeTest(name) {
    if (!process.env.AXE_PATH) return;
    if (!await p.evaluate(() => !!window.axe)) await p.addScriptTag({ path: process.env.AXE_PATH });
    t.eq(await p.evaluate(async () => (await axe.run('.arcade-view',
      { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map(v => [v.id, v.nodes.map(n => n.target)])), [], name + ' accessibility');
  }
  await t.signup(p, 'arcade@example.com');
  await t.go(p, 'arcade', '.arcade-view');
  t.check((await view.innerText()).includes('Space example'), 'Example is labelled for a new account');
  await axeTest('Menu');
  if (process.env.SHOTS) await t.shot(p, 'menu');
  await click('Play Signal sweep');
  t.eq(await p.locator('.arc-signal').count(), 3, 'Sample game works without any personal data');
  await click('Change game');

  const sid = (await t.api(p, 'POST', '/api/subjects', { name: 'Language' })).body.subject.id;
  const url = '/api/subjects/' + sid + '/flashcards';
  const pairs = { Red: 'Rouge', Blue: 'Bleu', Yellow: 'Jaune', Green: 'Vert' };
  for (const [front, back] of Object.entries(pairs)) await t.api(p, 'POST', url, { front, back, deck: 'Colours' });
  for (const [front, back, deck] of [
    ['Bird', 'Un oiseau', 'Animals'], ['Fill {{blank}}', 'blank', 'Animals'],
    ['<b>Phrase</b>', 'a'.repeat(138) + 'z', 'Long']
  ]) await t.api(p, 'POST', url, { front, back, deck });
  const before = (await t.api(p, 'GET', url)).body.cards;
  await p.reload();
  await p.setViewportSize({ width: 320, height: 740 });
  await t.go(p, 'arcade?subject=' + sid, '.arcade-view');
  await deck('Colours');
  await click('Play Pair repair');
  const choices = view.locator('.arc-signal');
  const wrong = await choices.evaluateAll((rows, pairs) => rows.flatMap((r,i) =>
    pairs[r.querySelector('b').textContent] !== r.querySelector('span').textContent ? [i] : []), pairs);
  await fits('Pair repair');
  await axeTest('Pair repair');
  await choices.nth(wrong[0]).press('Enter');
  await choices.nth(wrong[1]).press('Enter');
  await view.getByText('Pairs repaired').waitFor();
  await click('Change game');
  await click('Play Echo');
  await fits('Echo');
  await axeTest('Echo');
  await click('Hide answers');
  await click('See pairs again');
  await click('Hide answers');
  await click(pairs[await view.locator('.arc-board h3').innerText()]);
  await view.getByText('Recalled with help').waitFor();
  await click('Change game');
  await deck('Animals');
  t.check((await view.innerText()).includes('1 of 2 cards ready') && await button('Play Signal sweep').isDisabled(), 'Deck scoped and small pools explained');
  await fits('Menu');
  if (process.env.SHOTS) await t.shot(p, 'mobile');
  await view.getByLabel('Round size').selectOption('3');
  await button('Play Tile forge').press('Enter');
  await axeTest('Tile forge');
  await button('oiseau').press('Enter');
  await button('Un').press('Space');
  t.check((await view.innerText()).includes('Try a different order'), 'Wrong order is recoverable');
  await click('Undo');
  await click('Place next tile');
  await button('oiseau').press('Enter');
  await click('See results');
  await click('Retry with 1 card');
  await click('Un');
  await click('oiseau');
  await click('See results');
  t.check((await view.innerText()).includes('1 of 1 solved on the first try'), 'Retry resets hints and leaves correct recap');
  await click('Change game');
  t.check(await button('Play Tile forge').evaluate(el => el === document.activeElement), 'Focus returns to game button');
  await deck('Long');
  await click('Play Tile forge');
  t.eq(await view.locator('.arc-question').innerText(), '<b>Phrase</b>', 'Card HTML remains literal text');
  await click('Show answer');
  await fits('Long answer');
  await click('Change game');

  await deck('Colours');
  await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await click('Play Signal sweep');
  await axeTest('Signal sweep');
  await fits('Signal sweep');
  for (let i = 0; i < 3; i++) {
    const buttons = view.locator('.arc-signal');
    const choices = await buttons.evaluateAll(nodes => nodes.map(n => [n.children[0].textContent, n.children[1].textContent]));
    const changed = choices.findIndex(([key, value]) => pairs[key] !== value);
    t.eq(choices.filter(([key, value]) => pairs[key] !== value).length, 1, 'Only one transmission differs from its card');
    if (i === 0) {
      await buttons.nth((changed + 1) % 3).press('Enter');
      t.eq(await view.locator('.arc-signal:disabled').count(), 1, 'A correct pair is retired after selection');
    }
    await buttons.nth(changed).press('Enter');
    t.eq(await view.locator('.arc-answer strong').innerText(), pairs[choices[changed][0]], 'Correction shows the original answer');
    await click(i === 2 ? 'See results' : 'Next puzzle');
  }
  await click('Retry with 1 card');
  t.eq(await view.locator('.arc-signal').count(), 3, 'Replay uses the full deck for distractors');
  await click('Change game');

  await deck('Animals');
  await view.getByLabel('Guess side').selectOption('front');
  await click('Play Lantern');
  t.eq(await view.locator('.arc-question').innerText(), 'Un oiseau', 'Guess the front reverses direction');
  await axeTest('Lantern');
  await fits('Lantern');
  const input = view.getByLabel('Your answer');
  await input.fill('bird');
  await input.press('Enter');
  t.check((await view.innerText()).includes('Check the spelling'), 'Incorrect capitalisation shows feedback');
  await click('Light a clue');
  t.check((await view.locator('.arc-pattern').innerText()).includes('▢'), 'A clue keeps part of the answer hidden');
  await input.fill('Bird');
  await input.press('Enter');
  await click('See results');
  await axeTest('Summary');
  t.check((await view.innerText()).includes('0 of 1 solved on the first try'), 'Assisted recall stays available to retry');
  t.eq(await view.locator('.arc-recap a').getAttribute('href'),
    '#/decks?subject=' + sid + '&card=' + before.find(c => c.front === 'Bird').id, 'Recap links back to the exact saved card');
  t.eq((await t.api(p, 'GET', url)).body.cards, before, 'Cards and review dates unchanged');
  await t.go(p, 'arcade?subject=987654', '.arcade-view');
  t.check(await button('Play Lantern').isDisabled() && (await view.innerText()).includes('unavailable'), 'Missing subject does not silently open another deck');
  t.eq(t.errors(p), [], 'No browser errors');
});
