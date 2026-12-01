// E2E test of the real toolbar popup. Chrome sizes this popup from its content, so a width in vw collapses it.
// Every other e2e test opens the popup in a tab, where 100vw is the full window and hides that fault.

import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from './fixtures';

/** What the test reads from the popup. */
interface PopupSize {
  inner: number;
  main: number;
  overflowX: number;
  clipped: string[];
}

/**
 * Finds the DevToolsActivePort file of the newest test profile.
 * @returns The debugging port of the test browser.
 */
async function findDebugPort(): Promise<number> {
  const root = path.join(import.meta.dirname, '../../temp/e2e-profiles');
  const dirs = await Promise.all(
    (await readdir(root)).map(async (dir) => ({
      dir,
      time: (await stat(path.join(root, dir))).mtimeMs,
    }))
  );
  for (const { dir } of dirs.sort((a, b) => b.time - a.time)) {
    try {
      const text = await readFile(path.join(root, dir, 'data', 'DevToolsActivePort'), 'utf8');
      return Number(text.split('\n')[0]);
    } catch {
      // This profile has no port file. Try the next one.
    }
  }
  throw new Error('No DevToolsActivePort file in temp/e2e-profiles');
}

/**
 * Measures the popup over the DevTools protocol. Playwright does not list the toolbar popup as a page.
 * @param wsUrl - The WebSocket address of the popup target.
 * @returns The sizes of the popup and the controls that leave it.
 */
async function measure(wsUrl: string): Promise<PopupSize> {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
  const expression = `(() => {
    const clipped = [...document.querySelectorAll('main button, main select, main textarea, main h1')]
      .filter((node) => { const r = node.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; })
      .map((node) => node.tagName);
    return JSON.stringify({
      inner: innerWidth,
      main: document.querySelector('main.popup').getBoundingClientRect().width,
      overflowX: document.documentElement.scrollWidth - innerWidth,
      clipped,
    });
  })()`;
  const reply = new Promise<{ result: { result: { value: string } } }>((resolve) =>
    ws.addEventListener('message', (e) => resolve(JSON.parse(String(e.data))), { once: true })
  );
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression } }));
  const result = await reply;
  ws.close();
  return JSON.parse(result.result.result.value) as PopupSize;
}

test.use({ showWindow: true });

test('the toolbar popup is 450 px wide and every control sits inside it', async ({
  context,
  worker,
  openPage,
}) => {
  await openPage('a');
  await openPage('b');
  // Chrome can report no active window just after launch. Try again until the popup opens.
  await expect
    .poll(() =>
      worker.evaluate(async () => {
        try {
          await chrome.action.openPopup();
          return 'opened';
        } catch (error) {
          return String(error);
        }
      })
    )
    .toBe('opened');
  const port = await findDebugPort();
  let target: { url: string; webSocketDebuggerUrl: string } | undefined;
  await expect
    .poll(async () => {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as {
        url: string;
        webSocketDebuggerUrl: string;
      }[];
      target = list.find((t) => t.url.endsWith('/popup/index.html'));
      return target !== undefined;
    })
    .toBe(true);
  if (target === undefined) throw new Error('No popup target');
  const popupTarget = target.webSocketDebuggerUrl;
  // The popup fills its list after it opens. Wait for the layout to settle at its final width.
  await expect.poll(async () => (await measure(popupTarget)).main).toBe(450);
  const size = await measure(popupTarget);
  expect(size.inner).toBe(450);
  expect(size.overflowX).toBeLessThanOrEqual(0);
  expect(size.clipped).toEqual([]);
  expect(context.pages().length).toBeGreaterThan(0);
});
