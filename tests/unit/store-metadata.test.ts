// Guard: store metadata has no keyword lists (Chrome Web Store rejection "Yellow Argon", 2026-12-01)

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '@tests/helpers/source-scan';
import { describe, expect, it } from 'vitest';

const FORMAT_NAMES = ['Markdown', 'BBCode', 'HTML', 'CSV', 'JSON', 'Title & URL'];
const MAX_FORMAT_NAMES_PER_LINE = 2;

/** Count how many format names one line holds. */
function formatCount(line: string): number {
  return FORMAT_NAMES.filter((name) => line.includes(name)).length;
}

describe('store metadata keyword stuffing', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'src/manifest.json'), 'utf8')) as {
    description: string;
  };
  const listing = readFileSync(join(ROOT, 'docs/store-listing.md'), 'utf8');
  const start = listing.indexOf('### Description text');
  const end = listing.indexOf('## Privacy tab');
  const descriptionText = listing.slice(start, end);
  const privacyTab = listing.slice(end);
  const storeImages = readFileSync(join(ROOT, 'tests/e2e/store-images.spec.ts'), 'utf8');

  it('keeps the manifest description free of format lists', () => {
    expect(formatCount(manifest.description)).toBeLessThanOrEqual(MAX_FORMAT_NAMES_PER_LINE);
  });

  it('keeps every line of the store description free of format lists', () => {
    expect(start).toBeGreaterThan(-1);
    for (const line of descriptionText.split('\n')) {
      expect(formatCount(line), line).toBeLessThanOrEqual(MAX_FORMAT_NAMES_PER_LINE);
    }
  });

  it('keeps the single purpose text free of format lists', () => {
    const purpose = privacyTab.split('\n').find((l) => l.startsWith('| Single purpose')) ?? '';
    expect(formatCount(purpose)).toBeLessThanOrEqual(MAX_FORMAT_NAMES_PER_LINE);
  });

  it('keeps the screenshot captions free of format lists', () => {
    for (const line of storeImages.split('\n').filter((l) => /^\s+'.*',?$/.test(l))) {
      expect(formatCount(line), line).toBeLessThanOrEqual(MAX_FORMAT_NAMES_PER_LINE);
    }
  });

  it('does not repeat the rejected phrases', () => {
    const all = [manifest.description, listing.slice(0, end), storeImages].join('\n');
    expect(all).not.toMatch(/Paste plain lines, Markdown/);
    expect(all).not.toMatch(/URL, Title, Title & URL, Markdown/);
  });
});
