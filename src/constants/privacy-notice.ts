/**
 * The privacy notice: shown in the app (About & privacy, and the first-launch welcome) and
 * published at PRIVACY_POLICY_URL from docs/privacy/index.html (GitHub Pages).
 *
 * When you change it: update docs/privacy/index.html to match (a test checks the section
 * titles and the date), update LAST_UPDATED, and bump PRIVACY_NOTICE_VERSION if the change
 * matters to users, so the welcome screen is shown to everyone again.
 */

export const PRIVACY_NOTICE_VERSION = 1;
export const LAST_UPDATED = '30 November 2026';
export const PRIVACY_POLICY_URL = 'https://dammydev2.github.io/expenses-app/privacy/';
export const DEVELOPER_NAME = 'Damilola Yakubu';
export const CONTACT_EMAIL = 'damilolayakubu234@gmail.com';

export type NoticeSection = { title: string; paragraphs?: string[]; bullets?: string[] };

/** The short version on the first-launch welcome screen. */
export const WELCOME_POINTS = [
  {
    icon: 'cellphone-lock',
    title: 'Your data stays on this phone',
    text: 'No account, no server, no cloud. Nothing you enter is sent to us or anyone else.',
  },
  {
    icon: 'alert-circle-outline',
    title: 'Lose the phone, lose the data',
    text: 'Uninstalling the app, clearing its storage or a lost, broken or reset phone deletes everything. Nobody can recover it.',
  },
  {
    icon: 'backup-restore',
    title: 'Backups are up to you',
    text: 'Use Backup & export to save a file to your Google Drive, email or files. Protect it with a password, or keep the file private.',
  },
] as const;

export const PRIVACY_SECTIONS: NoticeSection[] = [
  {
    title: 'Your data stays on this phone',
    paragraphs: [
      'Everything you enter (expenses, categories, notes, closed months and settings) is stored only in this app’s private storage on your phone.',
      'There is no account, no server and no cloud sync. The app has no analytics, no advertising, no crash reporting and no tracking. The developer never receives, sees or stores any of your data.',
    ],
  },
  {
    title: 'When your data is lost',
    paragraphs: ['Because your data exists only on your phone, it is permanently deleted if:'],
    bullets: [
      'your phone is lost, stolen or broken',
      'you uninstall the app',
      'you use “Clear storage” or “Clear data” for the app in your phone’s settings',
      'you factory-reset your phone',
      'you move to a new phone without restoring a backup',
    ],
  },
  {
    title: 'Backups are your responsibility',
    paragraphs: [
      'Backup & export (in Settings) creates a backup file of all your data. You choose where it goes, for example your Google Drive, an email to yourself or your phone’s files. You can restore it later on this phone or a new one.',
      'Once you save or share a backup, that copy is under your control and the terms and privacy policy of the service you saved it to apply.',
      'You can protect a backup with a password. The file is then encrypted (AES-256) and can only be opened with that password, on any phone. The password is not stored anywhere: if you forget it, the backup can never be opened, and nobody, including the developer, can reset or recover it. A backup saved without a password is not encrypted: anyone who gets it can read your expenses, so keep it somewhere private.',
      'Restoring a backup replaces all data currently in the app.',
    ],
  },
  {
    title: 'Exports',
    paragraphs: [
      'CSV, Excel and PDF exports work the same way as backups: the app creates the file and you decide where it goes. Exports are never encrypted, so they can be opened in other apps. Treat them as private.',
    ],
  },
  {
    title: 'Notifications',
    paragraphs: [
      'The month-end and daily reminders are scheduled on your phone. No server sends them and nothing about them leaves your phone. You can turn the daily reminder off in Settings, and all notifications off in your phone’s settings.',
    ],
  },
  {
    title: 'App lock',
    paragraphs: [
      'If you turn on the app lock, the app asks your phone to confirm it’s you using your fingerprint, face or screen lock. Your phone does the check and only tells the app whether it succeeded. The app never receives or stores your fingerprint, face data or PIN.',
    ],
  },
  {
    title: 'Permissions',
    bullets: [
      'Notifications: to show the reminders. Optional.',
      'Biometrics: for the app lock. Only used if you turn the app lock on.',
    ],
  },
  {
    title: 'Android backup and phone transfer',
    paragraphs: [
      'The app turns off Android’s automatic backup of its data to your Google account. When you set up a new phone with Android’s phone-to-phone transfer, Android itself may still copy app data across; this is done by Android, not by the app. To be sure your data moves to a new phone, make a backup with Backup & export and restore it there.',
    ],
  },
  {
    title: 'No warranty, not financial advice',
    paragraphs: [
      'The app is provided free and “as is”, without any warranty. Totals, charts and exports are only as accurate as what you enter. The app is a personal record-keeping tool and does not give financial, tax or legal advice. The developer is not responsible for lost data or for decisions made using the app.',
    ],
  },
  {
    title: 'Your rights',
    paragraphs: [
      'Because the developer does not collect or process any of your personal data, there is no data held about you to access, correct or delete: you can view, change or delete everything yourself in the app, and uninstalling it removes it all.',
      'If you have a concern about privacy, you can contact the developer (below) or the Portuguese data protection authority, the Comissão Nacional de Proteção de Dados (CNPD, www.cnpd.pt).',
    ],
  },
  {
    title: 'Contact and changes',
    paragraphs: [
      `This app is developed by ${DEVELOPER_NAME}, based in Portugal. Questions: ${CONTACT_EMAIL}.`,
      'If this notice changes, the new version will be shown in the app and published at the address below, with a new date.',
    ],
  },
];
