import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  CONTACT_EMAIL,
  LAST_UPDATED,
  PRIVACY_POLICY_URL,
  PRIVACY_SECTIONS,
} from '@/constants/privacy-notice';

const html = readFileSync(join(__dirname, '../../../docs/privacy/index.html'), 'utf8');
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// If this fails, the in-app notice changed: run `npm run privacy` and commit docs/.
describe('published privacy page matches the app', () => {
  it('has the same date, contact and address', () => {
    expect(html).toContain(`Last updated ${LAST_UPDATED}`);
    expect(html).toContain(`mailto:${CONTACT_EMAIL}`);
    expect(html).toContain(PRIVACY_POLICY_URL);
  });

  it('has every section, paragraph and bullet', () => {
    for (const section of PRIVACY_SECTIONS) {
      expect(html).toContain(`<h2>${escape(section.title)}</h2>`);
      for (const text of [...(section.paragraphs ?? []), ...(section.bullets ?? [])]) {
        // Compare the text before any link markup the page adds.
        expect(html).toContain(escape(text.split(CONTACT_EMAIL)[0].split('www.')[0]));
      }
    }
  });
});
