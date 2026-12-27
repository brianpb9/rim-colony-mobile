// Optional browser regression. Install playwright-core in a separate QA directory,
// set NODE_PATH to its node_modules, and run against a local build with Chrome
// or Playwright WebKit. Each run uses an empty, non-persistent browser profile.
const { chromium, webkit } = require('playwright-core');
const assert = require('node:assert/strict');

async function main() {
  const webkitRun = process.argv[2] === 'webkit';
  const browser = await (webkitRun ? webkit.launch() : chromium.launch({ channel: 'chrome' }));
  try {
    const page = await browser.newPage({
      viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true,
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const button = name => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
    const tap = name => button(name).tap();
    const openMap = async () => {
      await tap('More');
      await tap('Drift-7 World Map');
      await button('Back to Colony').waitFor();
    };
    const closed = () => button('Close World Map').waitFor({ state: 'detached' });
    const checkExits = async () => {
      for (const name of ['Close World Map', 'Back to Colony']) {
        const safe = await button(name).evaluate(el => {
          const rect = el.getBoundingClientRect();
          const inset = side => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa' + side));
          const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          return el.contains(hit) && rect.width >= 44 && rect.height >= 44 &&
            rect.top >= inset('t') && rect.bottom <= innerHeight - inset('b') &&
            rect.left >= inset('l') && rect.right <= innerWidth - inset('r');
        });
        assert(safe, name + ' must be reachable without scrolling');
      }
    };
    await page.goto(process.argv[3] || 'http://127.0.0.1:8080/', { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: ':root {--sat:59px;--sab:34px;--sal:0px;--sar:0px}' });
    await tap('Play The First Roof');
    await openMap();
    await checkExits();
    await tap(/Lina.*Bolt Rifle/i);
    await tap(/Bram.*Autopistol/i);
    await tap(/launch expedition [(]2[/]3[)]/i);
    await page.getByText(/^2 scouts/).first().waitFor();
    await checkExits();
    await page.locator('.rf-modal-panel > .overflow-y-auto').evaluate(body => { body.scrollTop = body.scrollHeight; });
    await checkExits();
    await tap('Back to Colony');
    await closed();
    await button('Pause simulation').waitFor();
    await tap('Pause simulation');
    await openMap();
    await page.getByText(/^2 scouts/).first().waitFor();
    for (const tab of ['Factions & Market', 'Politics & Edicts', 'Echo & Time-Lapse', 'Sector Map']) {
      await tap(tab);
      await checkExits();
    }
    await page.evaluate(() => history.back());
    await closed();
    await button('Play simulation').waitFor();
    await openMap();
    await page.setViewportSize({ width: 852, height: 393 });
    await page.addStyleTag({ content: ':root {--sat:0px;--sal:59px;--sar:59px;--sab:21px}' });
    await checkExits();
    await tap('Close World Map');
    await closed();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await tap(/continue/i);
    await openMap();
    await page.getByText(/^2 scouts/).first().waitFor();
    await tap('Back to Colony');
    await closed();
    assert.deepEqual(errors, []);
    console.log('PASS: 2 scouts, both exits, browser Back, manual pause, rotation, reload');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
