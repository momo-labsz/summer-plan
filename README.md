# Summer plan

A small phone web app: a seafood-free meal plan for the week, a shopping list and weight progress.
It installs on the home screen and works offline. Everything personal stays on the phone.

## Run it on a computer

```
npm install
npm run dev
```

## Checks

```
npx vitest run          # unit tests
npx playwright test     # screen tests at phone size
npm run build && npm run size   # the JS must stay at or below 100 kB gzipped
```
