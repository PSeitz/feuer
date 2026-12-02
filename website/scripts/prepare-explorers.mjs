import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const websiteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(websiteDir, '..');
const staticDir = path.join(websiteDir, 'static');

const FEUER_BLOB = 'https://github.com/feuer-rs/feuer/blob/main/';
const FOYER_BLOB = 'https://github.com/foyer-rs/foyer/blob/main/';

fs.mkdirSync(staticDir, { recursive: true });

for (const file of ['architecture.html', 'queues.html']) {
  const html = fs.readFileSync(path.join(repoRoot, file), 'utf8');
  const rewritten = html.replace(/href="([^"]+)"/g, (match, href) => {
    if (
      href.startsWith('#') ||
      href.startsWith('http://') ||
      href.startsWith('https://') ||
      href.startsWith('/')
    ) {
      return match;
    }
    if (href.startsWith('foyer/')) {
      return `href="${FOYER_BLOB}${href.slice('foyer/'.length)}"`;
    }
    return `href="${FEUER_BLOB}${href}"`;
  });
  fs.writeFileSync(path.join(staticDir, file), rewritten);
}
