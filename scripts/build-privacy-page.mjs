/**
 * Builds docs/privacy/index.html (published with GitHub Pages) from the same text the app
 * shows: src/constants/privacy-notice.ts. Run after changing the notice:
 *
 *   npm run privacy
 *
 * Needs Node 22.18+ (imports the .ts file directly).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CONTACT_EMAIL,
  DEVELOPER_NAME,
  LAST_UPDATED,
  PRIVACY_POLICY_URL,
  PRIVACY_SECTIONS,
} from '../src/constants/privacy-notice.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs', 'privacy', 'index.html');

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Escapes, then turns the contact email and www.* addresses into links. */
const linkify = (text) =>
  escape(text)
    .replace(CONTACT_EMAIL, `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`)
    .replace(/\bwww\.([a-z0-9.-]+\.[a-z]{2,})/gi, '<a href="https://www.$1">www.$1</a>');

const sections = PRIVACY_SECTIONS.map((section) => {
  const paragraphs = (section.paragraphs ?? []).map((p) => `      <p>${linkify(p)}</p>`);
  const bullets = section.bullets?.length
    ? [`      <ul>`, ...section.bullets.map((b) => `        <li>${linkify(b)}</li>`), `      </ul>`]
    : [];
  return [`    <section>`, `      <h2>${escape(section.title)}</h2>`, ...paragraphs, ...bullets, `    </section>`].join('\n');
}).join('\n\n');

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Expense Tracker: Privacy notice</title>
  <meta name="description" content="Expense Tracker keeps all your data on your phone. No account, no server, no tracking.">
  <link rel="canonical" href="${PRIVACY_POLICY_URL}">
  <style>
    :root {
      --bg: #ffffff; --text: #1c1d1f; --muted: #60646c; --accent: #1c6fd1; --rule: #e0e1e6;
      color-scheme: light dark;
    }
    @media (prefers-color-scheme: dark) {
      :root { --bg: #111113; --text: #edeef0; --muted: #b0b4ba; --accent: #5ea2f0; --rule: #2e3135; }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; background: var(--bg); color: var(--text);
      font: 17px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    main { max-width: 680px; margin: 0 auto; padding: 48px 16px 64px; }
    h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 8px; }
    .updated { color: var(--muted); margin: 0 0 32px; }
    .summary { border-left: 4px solid var(--accent); padding: 4px 0 4px 16px; margin: 0 0 40px; }
    section { margin: 0 0 32px; }
    h2 { font-size: 1.2rem; margin: 0 0 8px; }
    p, ul { margin: 0 0 12px; }
    ul { padding-left: 24px; }
    a { color: var(--accent); }
    footer { border-top: 1px solid var(--rule); margin-top: 48px; padding-top: 16px; color: var(--muted); font-size: 0.95rem; }
  </style>
</head>
<body>
  <main>
    <h1>Expense Tracker: Privacy notice</h1>
    <p class="updated">Last updated ${escape(LAST_UPDATED)}</p>
    <p class="summary">In short: everything you enter stays on your phone. There is no account, no server and no tracking, and the developer never receives your data. If the phone or the app's data is lost, your data is lost too, unless you have made your own backup.</p>

${sections}

    <footer>
      Expense Tracker by ${escape(DEVELOPER_NAME)}. Contact: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.
    </footer>
  </main>
</body>
</html>
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
// No Jekyll processing on GitHub Pages: serve the files as they are.
writeFileSync(join(root, 'docs', '.nojekyll'), '');
console.log(`Wrote ${out}`);
