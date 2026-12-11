# SpendWise

A free, private personal expense and savings tracker, built India-first (₹ and Indian number formatting).

SpendWise runs entirely in your browser. There is no account, no server, no paid API, no ads and no tracking. Your data is stored on your device in IndexedDB, and you can back it up or move it with JSON and CSV files.

SpendWise never asks for a UPI PIN, a password, a CVV or bank log-in details, and it does not read SMS or connect to banks or payment apps.

## Features

- **Dashboard:** income, spending, amount saved and savings rate for the month, the overall budget left, daily and weekly pace, top categories, recent transactions and a comparison with last month.
- **Transactions:** quick add from anywhere, with amount, type, category, date, merchant, payment method (UPI, cash, debit card, credit card, bank transfer) and notes. You can edit and delete, search and filter, split a bill, record refunds and transfers, and you get a warning before saving a likely duplicate.
  - Refunds reduce spending in their category.
  - Transfers between your own accounts count as neither income nor spending.
  - A split bill records only your share and keeps the full amount.
- **Recurring payments and subscriptions:** due items show on the dashboard to record or skip. You see monthly and yearly cost and items worth reviewing. SpendWise cannot see whether you use a subscription and never claims that you don't.
- **Budgets:** monthly income or allowance, an overall limit, category budgets, optional carry-forward of unspent money, warnings at 50, 75, 90 and 100%, and planned one-off expenses.
- **Safe to spend:** how much you can still spend this month, shown step by step (income, spent so far, upcoming bills, planned expenses and goal contributions). It is an estimate, not a bank balance.
- **Savings goals:** progress, contributions and withdrawals, and the monthly amount needed to reach a goal by its date.
- **Insights:** rule-based checks such as frequent food delivery, small purchases that add up, category spikes, a rising food bill and a month that is running faster than usual. Each one shows the pattern, the amount, why it matters, a suggestion and the possible monthly and yearly saving. You can mark each one useful, unnecessary or justified. Potential savings are kept apart from what you actually saved.
- **Assistant:** answers questions like "How much did I spend on food this month?" from your own data, using fixed rules. No AI service is called.
- **Reports:** income vs spending, savings trend, spending by category, month-to-month comparison and budget vs actual, each with a table view.
- **CSV import and export:** column mapping, date format choice, validation, duplicate checks and a preview before anything is saved. Export filtered or all transactions.
- **Backup and restore:** a full JSON backup, checked before it replaces your data.
- **App:** dark and light themes (or follow the system), works on phones and desktops, installable as a PWA and usable offline.

## Getting started

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints, usually http://localhost:5173.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm run build` | Type-checks and builds the production app into `dist/` |
| `npm run preview` | Serves the production build locally |
| `npm run typecheck` | Runs the TypeScript compiler without emitting files |
| `npm run lint` | Runs ESLint |
| `npm test` | Runs all unit and integration tests once |
| `npm run test:watch` | Runs tests in watch mode |
| `npm run check` | Lint, type-check, test and build in one go |

## Deploying

`npm run build` produces a static site in `dist/`. Vite is configured with `base: './'`, so the build works from any path, including GitHub Pages or Netlify. The service worker needs the site to be served over HTTPS (or from localhost).

This repository deploys itself to GitHub Pages with `.github/workflows/deploy.yml`. Every push to `main` runs the lint, type-check, tests and build, and publishes the app only if all of them pass. Pages must be turned on once in the repository's Settings > Pages, with Source set to **GitHub Actions**.

## How it is built

- React 19, strict TypeScript, Vite, Tailwind CSS 4, Recharts, lucide-react icons, `idb` for IndexedDB and `vite-plugin-pwa`.
- `src/domain/` holds all the money logic as plain, tested functions with no UI code: calculations, budgets, recurring schedules, goals, safe-to-spend, duplicates, insights, the assistant, CSV and backups.
- `src/data/` is the IndexedDB layer. Every change is written in one transaction, so a failed save leaves your data as it was.
- `src/state/` is the app store. It saves to the database first and only then updates the screen.
- `src/components/` and `src/pages/` are the user interface.
- Money is stored as whole paise (integers), so totals never drift from floating-point rounding. Dates are stored as local `YYYY-MM-DD` strings.

## Tests

Tests use Vitest, Testing Library and `fake-indexeddb`:

- unit tests for every domain module, the database layer and backups;
- integration tests that drive the real app: adding, editing and deleting transactions, validation, the duplicate warning, split bills, search, CSV import, backup restore, data surviving a reload, and a check that every screen renders.

## Privacy

All data stays in your browser's storage on this device. Clearing site data, or using a private window, removes it, so download a backup regularly. Settings has a button to ask the browser to keep your data, and a button to delete everything.

## Known limitations

- Data is not synced between devices. Use a backup file to move it.
- CSV import cannot recreate split-bill details or recurring schedules. Use the JSON backup to move everything.
- Subscription review is based on cost and how often it renews, because SpendWise has no way to know how much you use a service.
- The reports screen loads the charting library on first visit, which makes it the largest download.
- `npm audit` reports a moderate advisory in a build-time dependency of the PWA plugin. It does not ship in the app.

## License

No license has been chosen yet. Until one is added, all rights are reserved by the repository owner.
