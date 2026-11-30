# Expense Tracker

An offline-first mobile app for logging daily spending and reviewing it month by month. Built with React Native (Expo) and SQLite. Android is the first target; iOS can follow from the same codebase.

> **Status:** Phase 4 complete: expense logging, monthly summary with charts, the month-end reminder with review / close / reopen, monthly Excel / PDF exports, and JSON backup and restore with CSV export. Next: Phase 5 (use it for a full month). See [Roadmap](#roadmap).
> For *why* the project uses this stack and design, see [`decision.md`](decision.md).

---

## Contents

- [What the app does](#what-the-app-does)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Data model](#data-model)
- [Reports and charts](#reports-and-charts)
- [Month close and notifications](#month-close-and-notifications)
- [Backup, restore and export](#backup-restore-and-export)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Building and releasing](#building-and-releasing)
- [Conventions](#conventions)
- [Testing](#testing)
- [Roadmap](#roadmap)

---

## What the app does

1. **Log an expense in a few seconds:** amount, category, date (defaults to today), optional note.
   *Example: €65.00 · Fuel/Car · 23 Nov 2026*
2. **Browse expenses** for any month, grouped by day with daily and monthly totals.
3. **See where the money went** with a category pie/donut chart, a bar chart of spending per day, and a bar chart comparing recent months.
4. **Review and close each month.** On the 1st of each month a local notification says, for example, *"October is over: you spent €1,240. Tap to review."* The review screen shows the charts and totals, and **Close month** marks the month as reviewed and optionally locks it.
5. **Keep data safe** by exporting to CSV (for spreadsheets) or JSON (a full backup that can be restored).

All data is stored **on the device** in SQLite. There is no account, no server, and no internet requirement.

---

## Features

### v1: MVP

| Feature | Description |
|---|---|
| Add expense | Numeric keypad opens automatically; last used category preselected; date defaults to today, and past dates are allowed |
| Edit / delete | Tap an expense to edit it; deleting shows an undo snackbar (soft delete) |
| Categories | Default set seeded on first launch (Groceries, Fuel/Car, Transport, Rent, Utilities, Eating out, Health, Shopping, Entertainment, Subscriptions, Other), each with an icon and colour. Categories can be added, renamed, reordered and archived |
| Monthly list | Current month by default, grouped by day with totals; previous/next month navigation |
| Monthly summary | Total spent, donut chart by category, bar chart by day, ranked category list with amounts and percentages |
| Month-end notification | Local notification on the 1st of each month, linking to that month's review |
| Daily reminder | Pop-up at a time you choose (10:00 PM by default) if you haven't added an expense for that day; tap to add one. Settings → Daily reminder |
| App lock | Optional (off by default): asks for the phone's fingerprint, face or screen lock when the app opens and after 3 minutes away (or immediately / 1 / 5 min). Settings → Security |
| Your own categories | Add, rename, recolour, change the icon, reorder and hide categories (e.g. split Utilities into Water and Electricity). Settings → Categories, or **Edit** next to *Category* on Add expense |
| Close month | Marks a month as reviewed, stores a total snapshot, and optionally locks edits (can be unlocked) |
| Export | CSV export (for spreadsheets) and a full JSON backup, through the share sheet (Drive, email, files…) |
| Monthly export | Any month as an Excel workbook (expenses + by-category sheets, real dates, € format, SUM totals) or an A4 PDF report, from the Summary or Review screen |
| Restore | Restore a JSON backup after a wipe or on a new phone, with a preview first and an undo straight after |
| Settings | Currency (EUR by default), locale formatting, notification time, first day of week |

### v2

- Monthly **budgets** per category and overall, with progress bars and warnings at 80% and 100%
- **Recurring expenses** (rent, subscriptions) added automatically or as pending items to confirm
- ~~**Daily reminder** to log spending~~ (done early: see Settings)
- **Month-over-month comparison** ("Groceries −18% vs September")
- **Search and filters** by category, amount, date range or note
- **Restore** from a JSON backup
- Payment method (cash / card / transfer)
- Dark mode, and an app lock using fingerprint or PIN

### v3 / later

Income tracking and savings, cloud sync across devices, shared household budgets, receipt photos, a home screen widget, PDF monthly report, multi-currency, tags, a yearly overview, and an iOS release.

---

## Tech stack

| Concern | Choice |
|---|---|
| Framework | [Expo](https://docs.expo.dev) SDK 58 · React Native 0.88 · React 19 |
| Language | TypeScript |
| Navigation | [expo-router](https://docs.expo.dev/router/introduction/) (file-based routes in `src/app/`) |
| Database | [expo-sqlite](https://docs.expo.dev/versions/latest/sdk/sqlite/), with plain SQL in repositories |
| Migrations | Hand-written, versioned with `PRAGMA user_version` (`src/db/migrations.ts`) |
| IDs | `expo-crypto` `randomUUID()` |
| Date picker | `@react-native-community/datetimepicker` |
| Icons | `@expo/vector-icons` (MaterialCommunityIcons) |
| Tests | Jest (`jest-expo`); repository tests use Node's built-in `node:sqlite` in memory |
| Charts | Hand-built with [react-native-svg](https://github.com/software-mansion/react-native-svg); geometry in `src/utils/chart-math.ts` (unit-tested) |
| Notifications | [expo-notifications](https://docs.expo.dev/versions/latest/sdk/notifications/): local scheduled notifications, no server |
| Dates | Small local helpers in `src/utils/dates.ts` (no library needed so far) |
| State | React state + a tiny `useSyncExternalStore` store; Zustand if it grows |
| Forms / validation | react-hook-form + zod *(to be added)* |
| Month export | [expo-print](https://docs.expo.dev/versions/latest/sdk/print/) (HTML → PDF); `.xlsx` written by `src/utils/xlsx.ts` and zipped with [fflate](https://github.com/101arrowz/fflate) |
| Export / restore | [expo-file-system](https://docs.expo.dev/versions/latest/sdk/filesystem/) (`File`, `Paths`), [expo-sharing](https://docs.expo.dev/versions/latest/sdk/sharing/), [expo-document-picker](https://docs.expo.dev/versions/latest/sdk/document-picker/) |
| Builds | EAS Build |

---

## Architecture

```
┌────────────────────────────────────────────────────────────┐
│  Screens (src/app/*)          expo-router routes            │
│    └─ use hooks / stores, render components                 │
├────────────────────────────────────────────────────────────┤
│  Components (src/components/*)  AmountInput, CategoryPicker,│
│                                 DonutChart, DailyBarChart…  │
├────────────────────────────────────────────────────────────┤
│  State (src/stores/*)          small shared UI state        │
│                                (e.g. undo-delete snackbar)  │
├────────────────────────────────────────────────────────────┤
│  Services (src/services/*)     notifications, export/backup,│
│                                month close, recurring       │
├────────────────────────────────────────────────────────────┤
│  Repositories (src/db/repos/*) ALL SQL lives here:          │
│                                expenses, categories,        │
│                                reports, months, settings    │
├────────────────────────────────────────────────────────────┤
│  SQLite (expo-sqlite, plain SQL) + versioned migrations     │
└────────────────────────────────────────────────────────────┘
```

Design principles:

- **Local-first.** SQLite on the device is the only data store. Sync is a future, optional layer and must not change the core model.
- **Screens never run SQL.** Data access goes through repositories, the same idea as a service/DAO layer in a PHP or Node backend.
- **Reports are computed, not stored.** Charts are built from aggregate queries each time a month is viewed, so they always reflect edits.
- **Sync-ready from day one.** Every table uses UUID primary keys, `created_at`, `updated_at`, and `deleted_at` (soft delete).

---

## Data model

```
categories ─┐
            │ 1..*
            ▼
         expenses            month_closures       settings
                             (one row per         (key/value)
budgets ──► categories        closed month)
recurring_expenses ──► categories
```

| Table | Purpose | Key columns |
|---|---|---|
| `categories` | Spending categories | `id` (UUID), `name`, `icon`, `color`, `sort_order`, `is_archived` |
| `expenses` | One row per expense | `id`, `amount_cents` (INTEGER), `currency`, `category_id`, `spent_on` (`YYYY-MM-DD`), `note`, `deleted_at` |
| `month_closures` | Reviewed/closed months (migration v3) | `month` (`YYYY-MM`), `closed_at`, `total_cents` (snapshot), `is_locked` |
| `settings` | App preferences | `key`, `value` |
| `budgets` *(v2)* | Monthly limits | `category_id` (NULL = overall), `amount_cents` |
| `recurring_expenses` *(v2)* | Repeating costs | `amount_cents`, `category_id`, `day_of_month`, `last_applied` |

Full SQL definitions and the report queries are in [`decision.md` § 7](decision.md#7-data-model-sqlite-schema).

**Rules that matter:**

- **Money is stored as integer cents**: `6500` = €65.00. Never store money as a float. Format only for display, using `Intl.NumberFormat`.
- **Expense dates are local calendar dates** (`YYYY-MM-DD`), not UTC timestamps, so an expense logged at 23:30 stays on the right day and in the right month.
- **A category with expenses is hidden (archived), never deleted**, because those expenses still reference it and must stay in every total. A category no expense has ever used (counting soft-deleted ones, which can still be undone) is deleted. At least one category always stays active.
- Category names are unique, case-insensitively, including hidden ones (the error points to *Restore*). Renaming or recolouring a category relabels its past expenses too, closed months included: only labels change, never amounts.
- Order on the Add expense screen is `sort_order`; the arrows on the Categories screen swap neighbours and renumber the active list. A new or restored category goes to the end. A new one gets the palette hue fewest active categories use (`suggestCategoryColor()`); choosing grey groups it into *Other* on the charts.
- **Schema changes go through migrations** and must never drop user data.

---

## Reports and charts

The **Summary** screen (`src/app/summary.tsx`) opens from the chart icon in the home header or by tapping the month total.

| Element | Data | Notes |
|---|---|---|
| Hero total + KPIs | Month total; daily average (over days elapsed); biggest day | |
| Donut by category | `categoryTotalsForMonth` → `foldCategories` | Up to **5 named slices + grey "Other"**; grey catch-all categories always go into Other. 2px gaps between slices. Tap a slice to show its amount in the centre |
| Category breakdown | Every category: icon, name, amount, %, count, share bar | Doubles as the donut's legend and its table view. Tapping a row highlights its slice |
| Bar per day | `dailyTotalsForMonth` → `fillDailyTotals` | Single series (blue), thin columns with rounded tops, hairline grid, clean € ticks. Tap or drag to read a day; defaults to showing the highest day. **Show table** lists every day with spending |
| Bar per month *(later)* | `SUM(amount_cents) GROUP BY substr(spent_on,1,7)` for the last 6–12 months | Trend view |
| Budget progress *(v2)* | Spent vs budget per category | Horizontal bars |

### Colour rules

- Category colours come from a **validated colour-blind-safe palette** (`src/constants/chart-palette.ts`): 8 hues in a fixed order, checked for colour-blind separation, normal-vision separation and contrast on the app's light (#fff) and dark (#000) backgrounds. Dark mode uses its own step of each hue.
- **A colour belongs to the category, not its rank**: Groceries is blue in every month and every chart.
- There are 10 named categories but only 8 hues, so Shopping/Entertainment and Rent/Subscriptions share a hue. Their **icons** tell them apart, and the donut never relies on colour alone: the breakdown list always shows names and amounts.
- Text is never drawn in a category colour; colour appears only on marks (slices, icons, bars).
- Stored category colours are the light-mode hex; render them with `categoryColor(hex, scheme)`.

## Month close and notifications

```
Home screen gains focus (app start, after every add/edit/delete)
  └─ refreshMonthEndReminder()
       └─ (re)schedules ONE local notification for the current month:
          id "month-end-review-2026-11", fires 1 Dec 09:00
          "November is over: You spent €1,240.00. Tap to review and close the month."

User taps the notification ──► /review/2026-11   (useNotificationObserver)
  ├─ status card: "Ready to close November?" → [Close November]
  ├─ comparison with October (↑/↓ amount and %)
  └─ the month's charts (MonthReport, shared with the Summary screen)

[Close November] ──► month_closures row (locked) + cancel any pending reminder
[Reopen November] ──► unlocked, still counts as reviewed; close again when done

Fallback: if last month has spending and no month_closures row,
          the home screen shows a "November isn't closed yet" banner.
```

- **Local notifications only**, through `expo-notifications`. This works in Expo Go; push notifications don't, but the app doesn't need them.
- **One reminder per month** (`month-end-review-YYYY-MM`), so rescheduling November's reminder never cancels October's if October's is still pending.
- **Permission** is requested once, right after the first expense is saved, never on first launch. Android 13+ needs the notification channels (`month-review`, `daily-reminder`, both high importance so they pop up) created first; `configureNotifications()` does that at startup.
- **If notifications were refused**, after the 3rd expense a one-time *Turn on reminders?* prompt explains what they're for. *Turn on* shows the system prompt again if the phone allows it, otherwise it opens the app's page in the phone's settings. The app-lock offer (after 5 expenses) never appears on the same save (`nudgeNotificationsAfterSave`).
- **Locking is enforced in the expenses repository** (`assertMonthOpen`), not just hidden in the UI. Adding, editing, moving an expense into or out of a closed month, deleting and undoing a delete all throw `MonthLockedError`. The UI also hides the + button for closed months and shows expenses read-only with a "Reopen" link.
- A month can only be closed after it ends.
- Notification taps only navigate to `/review/YYYY-MM` URLs (`parseReviewUrl`); any other URL in notification data is ignored.
- **Testing the reminder:** in development builds the Review screen has a *Dev only: send this month's reminder in 10 s* link. It's hidden in release builds (`__DEV__`).
- The status-bar notification icon is `assets/images/notification-icon.png` (generated by `npm run icons`). Expo Go uses its own icon; your icon appears in development and release builds.

### Daily reminder

A pop-up in the evening if nothing has been logged for the day. Set it up in **Settings** (⚙️ on the Home header): on/off and the time. It's **on at 22:00 by default** once notifications are allowed.

- **Local notifications can't check the data when they fire,** so `planDailyReminders()` (`src/services/daily-reminder.ts`, pure and tested) schedules one notification per day for the next **14 days** (`daily-reminder-YYYY-MM-DD`). The plan is rebuilt by `refreshDailyReminders()` on every Home focus, after the first expense, after a settings change and after a restore. Today's reminder is left out once an expense dated today exists, and if the time has already passed.
- If the app isn't opened for 14 days, the reminders stop.
- **Pop-up:** the Android channel `daily-reminder` has `HIGH` importance (heads-up). Android fixes a channel's importance when it is created, so changing it means a new channel id.
- **Tap → Add expense** (`/expense/new`, dated today). The tap handler only opens `/expense/new` and `/review/YYYY-MM`.
- Settings live in the `settings` table (`daily_reminder_enabled`, `daily_reminder_time` as `HH:MM`) and are included in backups. A broken value falls back to the default.
- If notifications are blocked, Settings shows a warning that opens the phone's app settings. In development builds there's a *Dev only: send the daily reminder in 10 s* link.

---

## Privacy notice and welcome screen

All data stays on the phone, so the notice explains what that means: no account, no server, no tracking; losing the phone, uninstalling or clearing storage loses everything; backups are the user's job.

- **One source of text:** `src/constants/privacy-notice.ts`. The app shows it in **Settings → About & privacy**; the first-launch welcome (`src/components/welcome.tsx`) shows the 3-point summary with **Got it**. It's information, not a legal acceptance.
- **Web version** (needed for Google Play later): `docs/privacy/index.html`, generated by `npm run privacy` and published with GitHub Pages at https://dammydev2.github.io/expenses-app/privacy/. A test fails if the page and the app text drift apart.
- **When you change the notice:** edit `privacy-notice.ts`, update `LAST_UPDATED`, run `npm run privacy`, commit `docs/`. Bump `PRIVACY_NOTICE_VERSION` if users should see the welcome screen again.
- **Android auto backup is off** (`android.allowBackup: false` in `app.json`), so app data isn't copied to the user's Google account behind their back; the notice says Android's phone-to-phone transfer may still copy it.
- **Turning on GitHub Pages (once):** push `docs/` to `main`, then on GitHub: repo **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/docs` → Save**.
- **Before publishing on Google Play:** revisit the notice (Play's Data safety form, a non-personal contact email).

---

## App lock

Off by default; turn it on in **Settings → Security**. It's offered once, after the 5th saved expense.

- **Uses the phone's own unlock** (`expo-local-authentication`): fingerprint or face, falling back to the phone's PIN, pattern or passcode, so a failed fingerprint never locks you out. The app never sees or stores a secret. Turning it on or off asks for the unlock first.
- **When it asks:** every app start, and when the app comes back after being in the background for the chosen time (**3 minutes** by default; Immediately, 1 or 5 minutes). Pure rules in `src/services/app-lock.ts` (tested); the lock screen and AppState handling in `src/components/app-lock.tsx`, which wraps the navigator in `_layout.tsx`.
- Screens keep running under the lock screen, so tapping a reminder opens its screen behind the lock.
- The prompt itself can send the app to the background (iOS passcode, Android's PIN screen on older versions); those moments are ignored so unlocking never re-locks.
- **If the phone's screen lock is removed** while the app lock is on, the app can't ask for it, so it turns the app lock off and says so.
- **App switcher:** iOS blurs the app while the lock is on (`enableAppSwitcherProtectionAsync`). Android can only blank the preview with `FLAG_SECURE`, which also blocks screenshots, so it's a separate switch: *Hide in recent apps* (off by default).
- **Limits:** this protects the screen, not the database file, and not backup/CSV files once shared.
- Settings keys: `app_lock_enabled`, `app_lock_timeout_seconds`, `hide_in_recents`, `app_lock_offered`. They are part of backups, so restoring a backup also restores the lock setting (applied on the next app start).
- Needs a development build (native modules `expo-local-authentication`, `expo-screen-capture`); Face ID doesn't work in Expo Go.

---

## Backup, restore and export

### Monthly export (Excel / PDF)

Open **Summary** (any month) or **Review**, then tap **Export October 2026 · Excel or PDF** (also the export icon in the Summary header) and choose a format. The file goes to the share sheet as `expenses-YYYY-MM.xlsx` or `expenses-YYYY-MM.pdf`.

| Excel (`.xlsx`) | PDF (A4) |
|---|---|
| **Expenses** sheet: Date, Category, Note, Amount. Frozen header, filters, `SUM` total | Header with status (closed / open), KPIs: total, count, per day, top category |
| **By category** sheet: Expenses, Amount, Share (formulas), totals | By-category table with share bars, then every expense; header repeats on each page |
| Dates are real dates, amounts are numbers in `€#,##0.00`, so sorting and sums work | Notes keep their line breaks |

- **One data model, two layouts.** `buildMonthStatement()` turns a month into a statement. `buildMonthWorkbook()` and `buildMonthHtml()` lay it out (`src/services/month-statement.ts`, pure and tested). `month-export.ts` loads, renders and shares.
- **The `.xlsx` writer is ours** (`src/utils/xlsx.ts`, ~250 lines): inline strings, a fixed set of named styles, widths, frozen rows, autofilter, formulas with cached values. It avoids a large spreadsheet library. Text cells are always text, so a note like `=SUM(…)` never runs.
- **The PDF is HTML** printed by `expo-print`. User text is HTML-escaped and only validated hex colours reach the CSS. The totals row is a normal last row, not `<tfoot>`, which Chrome repeats on every page.
- Includes only that month's live expenses. A month with none can't be exported.

### Backup and restore

Everything lives in SQLite on the phone, so the **Backup & export** screen (the backup icon on the Home header, route `/backup`) is the safety net.

| Action | What it does |
|---|---|
| **Save backup** | Writes every row (categories incl. archived, expenses incl. soft-deleted, closed months, settings) to `expense-tracker-backup-YYYY-MM-DD.json` and opens the share sheet. Records `last_backup_at` in `settings`. With **Protect with a password** on, the file is encrypted first and named `…-protected.json`. |
| **Export CSV** | Live expenses, oldest first: `Date, Month, Category, Amount, Currency, Note`. For spreadsheets only, it can't be restored. |
| **Choose backup file** | Picks a `.json`, validates all of it, shows what's inside (date, expense count, date range), and asks before replacing anything. A protected file asks for its password first. |
| **Undo restore** | Shown after a restore. Puts back the data the restore replaced. **Keep** deletes that copy. |

```
Backup file (formatVersion 1)
{ "format": "expense-tracker-backup", "formatVersion": 1, "schemaVersion": 3,
  "exportedAt": "2026-11-28T10:00:00.000Z",
  "data": { "categories": [...], "expenses": [...], "monthClosures": [...], "settings": {...} } }
```

- **The format is separate from the schema.** `formatVersion` only changes when the file layout changes, and `parseBackup()` must keep reading every older version. A schema migration doesn't change old backups.
- **Restore validates first, then replaces.** `parseBackup()` (`src/services/backup-format.ts`) checks types, integer cents within limits, real dates, unique ids, and that every expense's category exists. Nothing reaches the database unless the whole file passes. Errors are written for the user ("This backup is damaged: expense 12 has an invalid amount.").
- **Password-protected backups** (`src/services/backup-crypto.ts`, optional, off by default). The backup JSON is wrapped in an envelope: scrypt (N=2^15, r=8, p=1, 16-byte random salt) turns the password into a 256-bit key, and AES-256-GCM (12-byte random nonce) encrypts it. The header (format, version, scrypt settings, nonce) is authenticated as GCM additional data, so it can't be weakened without decryption failing. A wrong password and a changed file both fail the GCM check. The key comes only from the password, so the file opens on any phone. The password is never stored and can't be recovered. Pure JavaScript (`@noble/ciphers`, `@noble/hashes`, both ESM, hence `@noble` in Jest's `transformIgnorePatterns`); randomness comes from `expo-crypto`. The scrypt settings are stored in the file, so they can be raised later without breaking old backups.
  ```
  { "format": "expense-tracker-backup-encrypted", "formatVersion": 1,
    "kdf": { "name": "scrypt", "salt": "<base64>", "N": 32768, "r": 8, "p": 1 },
    "cipher": "aes-256-gcm", "nonce": "<base64>", "data": "<base64 ciphertext + tag>" }
  ```
- **Restore is all or nothing.** `replaceAllData()` deletes and re-inserts inside `withExclusiveTransactionAsync`, with prepared statements. If any insert fails, the database stays as it was. Closed months come back closed; the month lock doesn't apply to a restore.
- **Replace, not merge.** Restoring is for a wiped or new phone. Merging two phones' data belongs with sync (Phase 8).
- **Undo:** just before restoring, the current data is written to `before-restore.json` in the app's private document folder.
- **Files are private and short-lived.** Exports are written to `cache/exports/`, which is emptied before each export. The picker's cached copy is deleted after reading.
- **CSV safety:** text starting with `=`, `+`, `-`, `@` is prefixed with `'` so a note can't run as a spreadsheet formula. The file has a UTF-8 BOM so Excel shows `€` correctly. Amounts use a dot (`65.50`).
- **Android auto-backup** is turned off (`android.allowBackup: false` in `app.json`), so the database never goes to the user's Google account without them choosing to.
- **Not on web:** the screen says so. The share sheet can't share local files there.

---

## Project structure

Current layout (*planned* marks folders and files for later phases):

```
expense-tracker/
├── src/
│   ├── app/                      # expo-router routes (screens)
│   │   ├── _layout.tsx           # Root: SQLiteProvider (runs migrations) + Stack navigator
│   │   ├── index.tsx             # Home: month switcher, total, expenses grouped by day, + button
│   │   ├── expense/new.tsx       # Add expense
│   │   ├── expense/[id].tsx      # Edit / delete expense
│   │   ├── summary.tsx           # Monthly summary: donut, breakdown, daily bars
│   │   ├── review/[month].tsx    # Month review: close / reopen, vs previous month
│   │   ├── backup.tsx            # Backup & export: JSON backup, CSV, restore, undo
│   │   ├── settings.tsx          # Daily reminder on/off + time; link to Backup & export
│   │   ├── categories/           # index (list, reorder, hidden), new, [id] (edit, hide/delete)
│   ├── components/               # expense-form, expense-row, month-switcher,
│   │   │                         # category-icon, category-form, snackbar, themed-text/view
│   │   ├── charts/               # donut-chart, daily-bar-chart, category-breakdown
│   │   ├── month-report.tsx      # Hero, KPIs and charts for one month (Summary + Review)
│   │   └── month-export-button.tsx # "Export October 2026 · Excel or PDF"
│   ├── constants/                # theme.ts (UI colours, spacing), chart-palette.ts
│   ├── db/
│   │   ├── migrations.ts         # Versioned schema migrations (PRAGMA user_version)
│   │   ├── seed.ts               # Default categories + settings
│   │   ├── types.ts              # Category, Expense, ExpenseInput…
│   │   ├── repos/                # categories, expenses, reports, months, backup, settings: ALL SQL here
│   │   └── __tests__/            # Repository + migration tests (real SQL, in memory)
│   ├── hooks/                    # use-month-expenses, use-month-report, use-month-status,
│   │                             # use-notification-observer, use-theme, …
│   ├── services/                 # notifications.ts, month-reminder.ts, backup.ts (device I/O),
│   │                             # month-export.ts, share-file.ts; pure + tested:
│   │                             # backup-format.ts, expense-csv.ts, month-statement.ts,
│   │                             # daily-reminder.ts, month-reminder.ts
│   ├── stores/                   # undo-delete.ts
│   ├── test-utils/               # In-memory SQLite adapter for Jest
│   └── utils/                    # money.ts, dates.ts, chart-math.ts, csv.ts, xlsx.ts (+ __tests__)
├── assets/                       # Icons, splash
├── app.json                      # Expo config (name, icons, plugins)
├── package.json
├── tsconfig.json                 # `@/` path alias → src/
├── README.md                     # This file: technical overview
└── decision.md                   # Planning decisions and rationale
```

---

## Getting started

### Prerequisites

- **Node.js** (current LTS recommended) and npm
- An **Android phone** with **[Expo Go](https://play.google.com/store/apps/details?id=host.exp.exponent)** installed, *or* Android Studio with an emulator
- Any editor (PhpStorm/WebStorm or VS Code)

### Run locally

```bash
npm install          # install dependencies
npx expo start       # start the dev server
```

Then scan the QR code with Expo Go. The phone and computer must be on the same Wi-Fi network. Press `a` in the terminal to open an Android emulator instead, if one is installed.

### Resetting local data

The database lives inside the app (`expenses.db`). To start fresh while developing, clear the app's storage (Android: Settings → Apps → Expo Go → Storage → Clear data) or uninstall the app.

---

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Start the Expo dev server |
| `npm run android` | Start and open on Android device or emulator |
| `npm run ios` | Start and open on iOS simulator (macOS only) |
| `npm run web` | Run in the browser (handy for quick UI checks) |
| `npm run lint` | Run ESLint |
| `npm run icons` | Regenerate app icons + splash image from the logo |
| `npm test` | Run the Jest test suite |
| `npm run typecheck` | Type-check the project (`tsc --noEmit`) |
| `npx expo-doctor` | Check the project for dependency and config issues |

---

## Building and releasing

```bash
npm install -g eas-cli
eas login
eas build:configure

eas build -p android --profile preview      # installable .apk for testing
eas build -p android --profile production   # .aab for Google Play
```

### App icon and splash screen

All icons and the splash image are generated from one logo (a receipt with a € sign) by `assets/source/generate-icons.mjs`:

```bash
npm run icons   # regenerates everything in assets/images/ + assets/source/logo.svg
```

| File | Used for |
|---|---|
| `icon.png` (1024², opaque) | Main icon: Expo Go, iOS, store listing |
| `android-icon-foreground.png` + `android-icon-background.png` | Android adaptive icon (the launcher crops it into a circle, squircle, etc.) |
| `android-icon-monochrome.png` | Android 13+ themed icons (recoloured by the system) |
| `splash-icon.png` | Splash screen image (background colour set in `app.json`) |
| `favicon.png` | Web |

- To change the logo or brand colour, edit the script, run `npm run icons`, and **rebuild the app**. Icons and splash are native assets, so hot reload won't update them.
- The app keeps the splash visible until the database is open and migrated (`src/app/_layout.tsx`).
- **Expo Go shows neither the custom splash nor your launcher icon** (it shows its own). To see them, install a release build: `eas build -p android --profile preview`.

Before publishing on Google Play, you'll need a developer account (one-time fee), a privacy policy, the Data Safety form, the app icon and screenshots, and a closed testing period for new personal developer accounts. Check Google's current requirements before submitting.

---

## Conventions

- **TypeScript strict mode**; no `any` in repositories or services.
- **Imports** use the `@/` alias (`@/db/repos/expenses`).
- **Money**: integer cents everywhere; convert with the helpers in `src/utils/money.ts` only.
- **Dates**: `YYYY-MM-DD` strings for expense dates, `YYYY-MM` for months, ISO 8601 for timestamps; use the helpers in `src/utils/dates.ts`.
- **IDs**: UUID v4 strings.
- **Deletes**: soft delete (`deleted_at`); queries always filter `deleted_at IS NULL`.
- **Files**: `kebab-case.tsx` for components, matching the Expo template.

---

## Testing

- **Unit tests (Jest)** for `money.ts`, `dates.ts`, `chart-math.ts` (slices, axis ticks, SVG paths), `csv.ts`, `xlsx.ts` (zip parts, escaping, formulas, styles), the month statement (Excel sheets and PDF HTML), the backup format and validation (`backup-format.ts`), password-protected backups (`backup-crypto.ts`: round trip, wrong password, tampering, Unicode passwords), and the report aggregations. Most of the bugs that matter will be in these.
- **Repository tests** run the real migrations and SQL against an in-memory SQLite database (Node's `node:sqlite`, wrapped to look like expo-sqlite in `src/test-utils/test-db.ts`). The backup tests export a populated database, restore it into a fresh one and check every row matches, and check that a failed restore changes nothing.
- **Manual checklist** before each release: add, edit and delete an expense; switch months; close and reopen a month (and try editing while closed); on a fresh install check the welcome screen appears once and *Read the full privacy notice* opens About & privacy; turn the app lock on, leave the app for 3+ minutes and come back (and cancel the prompt once); add a category, rename one, reorder them and hide one that has expenses (check old expenses and the Summary still show it); send both dev test reminders and tap them (month-end → Review, daily → Add expense); add an expense today and check today's daily reminder is cancelled; save a backup, clear the app's storage, restore it and check the totals; undo a restore; open the CSV in a spreadsheet; export a month to Excel and PDF and check the totals match the Summary.

---

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 0 | Project setup (Expo, TypeScript, expo-router) | ✅ Done |
| 1 | Database layer, migrations, seed categories; add/list/edit/delete expenses; month navigation | ✅ Done |
| 2 | Summary screen: donut chart, daily bar chart, category breakdown | ✅ Done |
| 3 | Month-end notification, review screen, close/lock month | ✅ Done |
| 4 | CSV/JSON export, backup restore, monthly Excel/PDF export | ✅ Done |
| 5 | Use the app for a full month; collect issues | ⏳ Next |
| 6 | v2: budgets, recurring expenses, daily reminder, comparisons, search | |
| 7 | Release: icon, splash, privacy policy, Play Store | |
| 8 | Optional cloud sync (Node/PHP API + MySQL/Postgres) | |
