// Capture the same camera and aspect ratio as the interactive scene.
// Run against a local build with the GLBs installed in public/miniatures.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const sharp = require(process.env.SHARP_PATH || 'sharp');
const output = join(import.meta.dirname, 'renders', 'web');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--no-proxy-server'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
    reducedMotion: 'reduce',
  });
  await page.addInitScript(() => localStorage.setItem('analytics-consent-v1', 'no'));
  await page.goto('http://127.0.0.1:' + Number(process.argv[2] || 4200) + '/');
  await page.addStyleTag({
    content: `
    app-street.hero-stage {position:fixed;inset:0 auto auto 0;width:1600px;z-index:2000;display:block}
    app-street .frame {width:1600px;border-radius:0!important}
    app-street .frame::after,app-street .frame button {display:none!important}
  `,
  });
  const frame = page.locator('app-street .frame');
  await frame.hover();
  await page.locator('app-street .frame.live').waitFor();
  await page.mouse.move(0, 0);
  for (const [view, label] of [
    ['all', null],
    ['salon', 'Salon'],
    ['cafe', 'Kawiarnia'],
    ['workshop', 'Serwis'],
  ]) {
    if (label) {
      const control = page.getByRole('button', { name: label, exact: true });
      await control.evaluate((button) => button.click());
      await page.locator('app-street button[aria-pressed=true]').waitFor();
    }
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    const pixels = await page.screenshot({ clip: { x: 0, y: 0, width: 1600, height: 1000 } });
    for (const width of [800, 1600]) {
      const filename = 'street-' + view + '-v1-' + width + '.webp';
      const image = await sharp(pixels)
        .resize(width)
        .webp({ quality: 86, effort: 5 })
        .toFile(join(output, filename));
      console.log(filename, image.size);
    }
  }
} finally {
  await browser.close();
}
