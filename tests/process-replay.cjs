// Walks the public "how the bookshop is built" page through its five stages.
// Pass --live to check the production site, --capture <folder> to save a screenshot per stage.
const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright');

const dist = path.join(__dirname, '../dist');
const live = process.argv.includes('--live');
const capture = process.argv.indexOf('--capture');
const output = capture >= 0 ? process.argv[capture + 1] : null;
const origin = live ? 'https://me-owner.vercel.app' : 'https://process.test';
const entry = origin + '/samples/design-methods/process.html';
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.webp':'image/webp','.txt':'text/plain; charset=utf-8','.woff2':'font/woff2'};

async function serve(page) {
  await page.route(origin + '/**', async route => {
    const filename = path.resolve(dist, '.' + decodeURIComponent(new URL(route.request().url()).pathname));
    if (!filename.startsWith(dist + path.sep)) return route.abort();
    try { await route.fulfill({body: await readFile(filename), contentType: mime[path.extname(filename)] || 'application/octet-stream'}); }
    catch { await route.fulfill({status: 404, body: 'Fixture asset unavailable'}); }
  });
}

async function walk(page, wide) {
  const snap = async name => {
    if (!output || !wide) return;
    await page.waitForTimeout(400);
    await page.screenshot({path: path.join(output, 'process-' + name + '.png')});
  };
  const stage = index => page.locator('[data-stage="' + index + '"]');
  const open = async index => {
    await page.locator('[data-go="' + index + '"]').click();
    await stage(index).waitFor();
    assert.equal(await page.locator('.process-stage:visible').count(), 1);
    assert.equal(await page.locator('[data-go="' + index + '"]').getAttribute('aria-current'), 'step');
  };
  const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'The page should not scroll sideways');
  const checked = async (index, scenario) => {
    const list = stage(index).locator('[data-checks]');
    await stage(index).locator('[data-checks][data-done]').waitFor({timeout: 30000});
    assert.equal(await list.locator('li[data-result="fail"]').count(), 0, 'No blocking check may fail: ' + await list.innerText());
    assert.equal(await list.locator('li[data-result="pass"]', {hasText: '기능 · ' + scenario}).count(), 1);
    assert.deepEqual(await list.locator('li[data-result="manual"] b').allInnerTexts(), ['스토어 제출']);
    assert.match(await list.locator('[role=status]').innerText(), /^검사 \d+개 중 \d+개 통과 · 사람이 확인할 항목 1개$/);
  };

  await page.goto(entry);
  await stage(0).waitFor();
  assert.equal(await page.locator('[data-prev]').isDisabled(), true);
  await stage(0).locator('[data-plan]').getByText('독립서점을 찾는 독자').waitFor();
  const plan = stage(0).locator('iframe');
  assert.equal(await plan.getAttribute('sandbox'), '');
  assert.deepEqual(await plan.contentFrame().locator('li h2').allInnerTexts(), ['우리 동네 서점', '서점의 신간', '내 책장']);
  assert.equal(await stage(0).locator('.device-iphone-14-pro').count(), 1);
  await fits(); await snap('1-plan');

  await open(1);
  const wire = stage(1).locator('.board-frame.wire-live:visible iframe').contentFrame();
  await wire.getByRole('button', {name: '초록문서점', exact: true}).click();
  await wire.getByRole('heading', {name: '서점의 신간', exact: true, level: 1}).waitFor();
  await wire.getByText('고사리의 안부', {exact: true}).waitFor();
  await fits(); await snap('2-wireframe');

  await open(2);
  const first = stage(2).locator('[data-app] iframe');
  assert.equal(await first.getAttribute('sandbox'), 'allow-scripts');
  await first.contentFrame().locator('#open-new').click();
  await first.contentFrame().getByRole('heading', {name: '골목을 걷는 문장들'}).waitFor();
  await checked(2, '신간을 책장에 담기');
  await fits(); await snap('3-review');

  await open(3);
  const app = stage(3).locator('[data-app] iframe').contentFrame();
  await app.locator('[data-open-store]').nth(1).click();
  await app.locator('#new-list [data-save-book]').first().click();
  await app.locator('#tab-shelf').click();
  assert.equal(await app.locator('#shelf-list [data-book-id]').count(), 1);
  await stage(3).locator('.process-mock img').evaluate(image => image.decode());
  await fits(); await snap('4-design');

  await open(4);
  await checked(4, '서점을 골라 신간을 책장에 담기');
  assert.equal(await page.locator('[data-next]').isDisabled(), true);
  const download = page.waitForEvent('download');
  await stage(4).locator('[data-download]').click();
  assert.deepEqual(await readFile(await (await download).path()), await readFile(path.join(dist, 'samples/design-methods/app-f.txt')));
  await fits(); await snap('5-release');

  // Automatic replay starts over from planning and stops when the visitor picks a stage.
  const play = page.locator('[data-play]');
  await play.click();
  await stage(0).waitFor();
  assert.equal(await play.getAttribute('aria-pressed'), 'true');
  await open(1);
  assert.equal(await play.getAttribute('aria-pressed'), 'false');

  await page.goto(entry + '#4');
  await page.reload();
  await stage(3).waitFor();
}

(async () => {
  // Clicks land inside scaled, sandboxed app frames only when those frames share the page's process.
  const browser = await chromium.launch({channel: 'msedge', args: ['--disable-features=IsolateSandboxedIframes']});
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({viewport: {width, height: 900}, locale: 'ko-KR', deviceScaleFactor: output ? 2 : 1});
      page.setDefaultTimeout(10000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      if (!live) await serve(page);
      await walk(page, width === 1280);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Verified plan, wireframe, review, design and release stages of the bookshop replay at 390px and 1280px' + (live ? ' on production.' : ' locally.'));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
