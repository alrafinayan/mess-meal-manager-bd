# 🍛 Mess Meal Manager BD

A complete meal, bazar and monthly-settlement manager for Bangladesh mess,
hostel and shared-flat life. Track who ate how many meals, who did the bazar,
shared costs like rent share / gas / wifi / maid, and member deposits — then
get the meal rate and a clear *"ke kake koto dibe"* (who pays whom) settlement
for any month, in Taka (৳).

**Live demo:** https://alrafinayan.github.io/mess-meal-manager-bd/

No sign-up, no server: everything is saved in your browser's `localStorage`,
so your mess hisab never leaves your device. Export a JSON backup any time
and import it on another phone.

## Features

- **Members** — add, edit and delete mess members (with optional phone).
  Deleting a member also removes their linked entries, after a warning.
- **Daily meal entries** — breakfast, lunch, dinner and **guest meals** per
  member per date. Half meals (`0.5`) are supported; guest meals are charged
  to the host member.
- **Bazar / market entries** — date, buyer, amount and an items note
  (e.g. "Rice 10kg, dal, chicken, oil"). Who did the bazar is tracked and
  shown per member for transparency.
- **Shared costs** — rent share, gas, wifi, maid (bua), electricity, water,
  service charge and more, split **equally** among all members.
- **Deposits** — per-member deposits with date and note (bKash / cash).
- **Month filter** — switch to any month; every table, total and the report
  follow the selected month.
- **Dashboard** — total meals, total bazar, **meal rate**
  (`total bazar ÷ total meals`), shared costs and per-member share, total
  deposits, and the mess fund balance.
- **Monthly hisab table** — per member: meals, guest meals, meal cost,
  shared share, deposit, bazar done and final balance
  (`deposit − meal cost − shared share`; positive = gets money back,
  negative = still has to pay).
- **Settlement list** — a short who-pays-whom list that settles the month
  with the fewest transfers.
- **Search / filter** — search meals, bazar, shared costs and deposits by
  member, items, category, note or date.
- **Export / import JSON** — full backup and restore, with validation so a
  broken or wrong file cannot wipe your data.
- **Printable monthly report** — the Print button produces a clean report
  (dashboard, hisab table, settlement) with print-specific CSS.
- **Demo data** — first load seeds a realistic current-month mess
  (4 members, daily meals, bazar, shared costs, deposits) so you can see how
  it works immediately. Restore the demo or clear everything from the Data card.
- **Polished, responsive UI** — works on phone and desktop, no external CDN,
  no frameworks, no build step.

## How the hisab works

```
meal rate      = total bazar cost ÷ total meals (guest meals included)
shared share   = total shared costs ÷ number of members
member balance = deposits − (member meals × meal rate) − shared share
mess fund      = total deposits − total bazar − total shared costs
```

Bazar is bought out of the deposit pool, so the buyer is recorded for
transparency but not double-counted in the balance. All money values are
rounded sensibly to 2 decimals (paisa).

## Run locally

Just open `index.html` in a browser — that's it.

Or serve it:

```bash
# Python
python3 -m http.server 8000
# then visit http://localhost:8000

# Node (if you have it)
npx serve .
```

## Tests

Core money logic lives in `logic.js` (pure functions, no DOM) and is tested
with plain Node — no dependencies:

```bash
node tests/logic.test.js
```

13 tests cover meal counting (guest + half meals), date/month validation,
monthly filtering, meal rate, equal shared-cost split, member balances,
dashboard totals and fund balance, settlement transfers, entry validation,
import validation/cleaning, search, rounding and Taka formatting
(including lakh-style grouping, e.g. `৳ 1,00,000.00`), and empty-state safety.

## Project structure

```
mess-meal-manager-bd/
├── index.html          # Page structure: dashboard, hisab report, entry forms
├── styles.css          # Responsive UI + printable report styles
├── app.js              # UI wiring, localStorage, seed data, export/import
├── logic.js            # Pure logic (browser window.MessLogic + Node exports)
├── tests/
│   └── logic.test.js   # Node tests for logic.js (no dependencies)
├── README.md
├── LICENSE             # MIT
└── .gitignore
```

## Tech

Vanilla HTML, CSS and JavaScript. No frameworks, no CDN, no build tools —
so it loads fast on any connection and works offline after the first load
(data persists in `localStorage`).

## License

MIT — see [LICENSE](LICENSE).
