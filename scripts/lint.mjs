import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pages = [
  'public/art/index.html',
  'beatmaker.html',
  'chillbill/index.html',
  'chillbill/support/index.html',
  'chillbill/privacy/index.html',
  'public/two-in-flow/index.html',
  'public/two-in-flow/privacy/index.html',
  'public/two-in-flow/terms/index.html',
  'public/two-in-flow/imprint/index.html',
];
// App websites get structure and link checks.
const appSites = ['chillbill/', 'public/two-in-flow/'];
// Sites whose relative links break because Vercel drops trailing slashes.
const absoluteLinkSites = ['public/two-in-flow/'];
const issues = [];

for (const relativePage of pages) {
  const filename = path.join(root, relativePage);
  const html = await readFile(filename, 'utf8');
  const checks = [
    [/<!doctype html>/i, 'missing doctype'],
    [/<html[^>]+lang=["'][^"']+["']/i, 'missing document language'],
    [/<title>[^<]+<\/title>/i, 'missing title'],
    [/<meta[^>]+name=["']description["']/i, 'missing meta description'],
  ];

  for (const [pattern, message] of checks) {
    if (!pattern.test(html)) issues.push(`${relativePage}: ${message}`);
  }

  if (appSites.some((site) => relativePage.startsWith(site))) {
    const h1Count = (html.match(/<h1(?:\s|>)/gi) ?? []).length;
    if (h1Count !== 1) issues.push(`${relativePage}: expected one h1, found ${h1Count}`);

    for (const image of html.matchAll(/<img\b[^>]*>/gi)) {
      if (!/\balt=["'][^"']*["']/i.test(image[0])) {
        issues.push(`${relativePage}: image is missing alt text`);
      }
    }

    for (const target of html.matchAll(/(?:href|src)=["']([^"']+)["']/gi)) {
      const reference = target[1];
      if (reference === '/') continue;
      if (/^(?:https?:|mailto:|tel:|#|data:)/.test(reference)) continue;
      const cleanReference = reference.split(/[?#]/)[0];
      if (
        !cleanReference.startsWith('/') &&
        absoluteLinkSites.some((site) => relativePage.startsWith(site))
      ) {
        issues.push(`${relativePage}: use an absolute path instead of ${reference}`);
        continue;
      }
      // Pages in public/ are served from the site root.
      const siteRoot = relativePage.startsWith('public/') ? path.join(root, 'public') : root;
      const localPath = cleanReference.startsWith('/')
        ? path.join(siteRoot, cleanReference)
        : path.resolve(path.dirname(filename), cleanReference);
      // cleanUrls serves /page from page.html or page/index.html.
      const candidates = path.extname(localPath)
        ? [localPath]
        : [path.join(localPath, 'index.html'), `${localPath}.html`];
      let found = false;
      for (const candidate of candidates) {
        try {
          await access(candidate);
          found = true;
          break;
        } catch {
          // Try the next candidate.
        }
      }
      if (!found) issues.push(`${relativePage}: local reference not found: ${reference}`);
    }
  }
}

for (const stylesheet of [
  'chillbill/assets/chillbill.css',
  'public/two-in-flow/assets/two-in-flow.css',
  'public/two-in-flow/assets/legal.css',
]) {
  const css = await readFile(path.join(root, stylesheet), 'utf8');
  const openingBraces = (css.match(/{/g) ?? []).length;
  const closingBraces = (css.match(/}/g) ?? []).length;
  if (openingBraces !== closingBraces) issues.push(`${stylesheet}: unbalanced braces`);
}

if (issues.length > 0) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Validated ${pages.length} HTML pages and CSS files.`);
}
