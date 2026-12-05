import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const websiteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(websiteDir, '..');
const staticDir = path.join(websiteDir, 'static');
const generatedDir = path.join(websiteDir, 'src', 'generated');

const FEUER_BLOB = 'https://github.com/feuer-rs/feuer/blob/main/';
const FOYER_BLOB = 'https://github.com/foyer-rs/foyer/blob/main/';

function rewriteLinks(html) {
  return html.replace(/href="([^"]+)"/g, (match, href) => {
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
}

function extractExplorer(file) {
  const raw = fs.readFileSync(path.join(repoRoot, file), 'utf8');
  const embedded = raw.replace(/<!-- standalone:start -->[\s\S]*?<!-- standalone:end -->/g, '');

  const styleMatch = embedded.match(/<style>([\s\S]*?)<\/style>/);
  const bodyMatch = embedded.match(/<body>([\s\S]*?)<\/body>/);
  if (!styleMatch || !bodyMatch) {
    throw new Error(`Failed to extract <style> and <body> from ${file}`);
  }

  return {
    css: `${styleMatch[1].trim()}\n`,
    html: rewriteLinks(bodyMatch[1]).trim(),
  };
}

function redirectHtml(targetPath, title) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <link rel="canonical" href="${targetPath}">
  <meta http-equiv="refresh" content="0; url=${targetPath}">
  <script>location.replace(${JSON.stringify(targetPath)} + location.hash);</script>
</head>
<body>
  <p>Redirecting to <a href="${targetPath}">${targetPath}</a>...</p>
</body>
</html>
`;
}

fs.mkdirSync(staticDir, { recursive: true });
fs.mkdirSync(generatedDir, { recursive: true });

const architecture = extractExplorer('architecture.html');
const queues = extractExplorer('queues.html');

fs.writeFileSync(path.join(generatedDir, 'architecture.css'), architecture.css);
fs.writeFileSync(path.join(generatedDir, 'queues.css'), queues.css);
fs.writeFileSync(
  path.join(generatedDir, 'explorers.json'),
  `${JSON.stringify({ architecture: architecture.html, queues: queues.html }, null, 2)}\n`,
);

fs.writeFileSync(
  path.join(staticDir, 'architecture.html'),
  redirectHtml('/architecture', 'Architecture · Feuer'),
);
fs.writeFileSync(
  path.join(staticDir, 'queues.html'),
  redirectHtml('/queues', 'I/O Queues · Feuer'),
);
