# Summer plan

A small phone web app for one fixed, seafood-free meal plan of 26 weeks, from Monday 21 December 2026
to Friday 25 June 2027. Two food weeks, A and B, take turns. For each day it shows the gym routine, the
meals, the lunch boxes and what to cook that evening; for each week the two shops; and on 13 Sundays
the weight check that says whether to keep going, eat a little less or eat a little more.
It installs on the home screen and works offline. Everything personal stays on the phone.

The food can start on any weekend. The app asks once whether it has started, and if not, on which
weekend it will. Until then it shows only the gym days, what to have at home, and the first shop for
an empty kitchen. A weight check counts from the second week with the plan's food.

## Put it on your Android home screen

1. Open the app's link in **Chrome** on the phone.
2. Tap the **three dots** at the top right.
3. Tap **Add to home screen** (on some phones it says **Install app**).
4. If Chrome asks, choose **Install**, not "Create shortcut".
5. The sun icon is now on your home screen. Open the app from there.

After the first visit it also works without internet, for example in the store.
A new version comes when the app is opened with internet. The screen then opens again by itself, once;
when you are already using it, the new version waits for the next opening.

## Your data

- Your weights, shopping ticks, the plan changes you apply and the week your food starts are saved
  **only on this phone**. Nothing is sent anywhere. There are no accounts and no tracking.
- To keep a copy, open **Settings** and tap **Save backup file**. To bring it back, tap **Open backup file**.
- If you clear Chrome's site data or uninstall the app, the data on the phone is gone, so save a
  backup now and then.

## Food safety

No fish, shellfish or seaweed in any meal. The shopping list names the products the plan was made
with; their prices (with their dates) can be shown or hidden. Always check labels for fish and shellfish.

## Nutrition data

Nutrition values come from the food database of Livsmedelsverket, the Swedish Food Agency,
published as open data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
How each value was taken is in [docs/nutrition-sources.md](docs/nutrition-sources.md).

## For developers

```
npm install
npm run dev                     # local server
npx vitest run                  # unit tests
npx playwright test             # screen tests at phone size (320, 360 and 412 px; normal, 150 % and 200 % font)
npm run build && npm run size   # the JS must stay at or below 100 kB gzipped
node scripts/fetch-nutrition.mjs   # rebuild src/data/ingredients.json from Livsmedelsverket
npm run sync-plan               # copy in the plan data (src/data/rotation-weeks.json); owner's computer only
```

The plan data is made outside this repo. `npm run sync-plan` copies it in when the git-ignored file
`.plan-source` names where it is; the committed copy is what the app and CI use.

Tech: TypeScript, Preact, Vite, vite-plugin-pwa, idb. Deployed to GitHub Pages by
`.github/workflows/deploy.yml` on every push to `main`.
