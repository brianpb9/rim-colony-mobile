const { chromium, webkit } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const url = process.argv[2] || process.env.URL || 'http://127.0.0.1:5196';
const dir = path.resolve(process.env.DIR || path.join(require('node:os').tmpdir(), 'rimfront-stories'));
fs.mkdirSync(dir, { recursive: true });
const paths = {
  give: ['Feed Bram', 'Approve table', 'The kitchen table is ready'],
  split: ['Share it', 'Approve cover', 'Nara got a break'],
  watch: ['Feed Dax', 'Accept offer', 'Open map'],
  wall: ['Feed Bram', 'Repair wall first', 'The wall is secure'],
};
async function run(browser, key, width, height) {
  const [choice, promise, expected] = paths[key];
  const log = [],
    start = Date.now(),
    name = key + '-' + width + 'x' + height;
  const print = (...parts) => {
    const line = [name, Math.round((Date.now() - start) / 100) / 10, ...parts].join(' ');
    console.log(line);
    log.push(line);
  };
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  });
  let page;
  async function visit() {
    page = await context.newPage();
    page.setDefaultTimeout(14000);
    page.on('pageerror', (e) => print('ERROR', e.message));
    if (url.startsWith('http://127.0.0.1')) await page.routeWebSocket(/127\.0\.0\.1/, (ws) => {});
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  }
  const button = (n) => page.getByRole('button', { name: n, exact: typeof n === 'string' }).first();
  const tap = async (n) => button(n).tap();
  const camp = () => page.locator('section.camp-story');
  const snap = async (stage) => {
    await page.waitForTimeout(115);
    const panel = camp();
    const line = (await panel.isVisible()) ? await panel.innerText() : '';
    print(stage, line.replace(/\n/g, ' · '));
    await page.screenshot({ path: path.join(dir, name + '-' + stage + '.png') });
    if (line && stage !== 'map') {
      const bad = await panel.locator('button').evaluateAll((btns) =>
        btns
          .filter((button) => {
            const r = button.getBoundingClientRect();
            return (
              r.left < 0 ||
              r.top < 0 ||
              r.right > innerWidth + 0.5 ||
              r.bottom > innerHeight + 0.5 ||
              r.width < 43.5 ||
              r.height < 43.5
            );
          })
          .map((button) => [button.textContent, button.getBoundingClientRect().toJSON()])
      );
      assert(!bad.length, 'Bad tap targets ' + JSON.stringify(bad));
    }
  };
  try {
    await visit();
    await tap('Customize colony');
    await tap('Meet the crew');
    await tap('The Last Meal');
    await tap('Done');
    for (let i = 0; i < 2; i++) {
      await tap('Next');
      await page.waitForTimeout(230);
    }
    await tap('Start colony');
    await button(choice).waitFor({ timeout: 27000 });
    await snap('choice');
    await tap(choice);
    await page.getByTestId('camp-recover').waitFor({ timeout: 18000 });
    await snap('served');
    await page.close();
    await visit();
    await tap('Continue');
    await camp().waitFor();
    await snap('resumed');
    if (!(await button(promise).isVisible())) await tap('Set speed 3x');
    await button(promise).waitFor({ timeout: 45000 });
    await snap('promise');
    await tap(promise);
    if (await button('Play simulation').isVisible()) await tap('Set speed 3x');
    if (key === 'watch') {
      await tap(expected);
      await button('Close World Map').waitFor();
      await snap('map');
      const map = (await page.locator('body').innerText()).split('Sector Map').pop();
      print('Map', map.slice(-900).replace(/\n/g, ' · '));
      await page
        .getByRole('button', { name: /Dax.*Bolt Rifle.*Pick/i })
        .first()
        .tap();
      const outbound = page.getByText('Night watch · 20% shorter outbound trip');
      await outbound.scrollIntoViewIfNeeded();
      await snap('travel');
      await tap(/Launch Expedition \(1\/3\)/i);
      await page
        .getByText(/Active Field Expeditions/)
        .first()
        .waitFor();
      await tap('Close World Map');
      await camp().getByText('The expedition is underway').waitFor();
      await snap('complete');
    } else {
      await camp().getByText(expected).waitFor({ timeout: 65000 });
      await snap('complete');
      await camp().getByRole('button', { name: 'Done' }).tap();
    }
    assert(!log.some((line) => line.includes('ERROR')));
    print('PASS');
  } catch (e) {
    print('FAIL', e.message);
    if (page && !page.isClosed()) {
      print('PAGE', (await page.locator('body').innerText()).slice(-1400).replace(/\n/g, ' · '));
      await snap('failure');
    }
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(dir, name + '.log'), log.join('\n') + '\n');
    await context.close();
  }
}
(async () => {
  const browser = process.env.WEBKIT
    ? await webkit.launch()
    : await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  try {
    await Promise.all(
      (process.env.CASES || 'give split watch').split(' ').map((spec) => {
        const [key, width = 390, height = 844] = spec.split(',');
        return run(browser, key, Number(width), Number(height));
      })
    );
  } finally {
    await browser.close();
  }
})();
