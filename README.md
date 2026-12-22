# Athlete OS

A personal training, nutrition and body-composition app for people who lift, run and race. It runs on your own Mac and syncs with your iPhone. There's no account and no cloud: your data stays on your devices.

<p>
  <img src="docs/screenshots/today.jpg" alt="Today: readiness, fuel, plan and weight trend" width="720">
  <img src="docs/screenshots/phone-today.jpg" alt="Today on iPhone" width="180">
</p>

## What it does

- **Today:** a morning check-in gives a readiness score, alongside today's plan, calories and protein left, and a daily checklist with streaks.
- **Nutrition:** log meals from your foods, saved meals, yesterday's meals, a photo, a barcode, a plain description ("2 eggs, toast, 150 g chicken") or by hand. Unknown barcodes, like bakery and butcher labels, are typed in once and remembered. An adaptive target learns your real energy expenditure from your intake and weight trend.
- **Training:**
  - **Gym:** templates, set logging with RIR, a rest timer, last time's numbers and personal records.
  - **Running:** pace, heart-rate zones, a training-load ratio, shoe mileage and an 80/20 week planner.
  - **HYROX:** station splits.
- **Body:** weight with a 7-day trend line, body-composition scans (Boditrax, InBody or any BIA scale) with a muscle and fat body map, and progress photos.
- **Plan:** goals with countdowns, a weekly review and an AI coach.
- **AI is optional.** With an Anthropic API key, Claude reads meal descriptions, plans your week and answers questions about your own numbers. Without a key, food photos go through your own free Claude account by copy and paste, and everything else still works through built-in rules and a food table.
- **Strava:** import runs from Strava's free data export or from single GPX/TCX files. Automatic import is available with a Strava API subscription.
- **Private by default:** only the Mac and devices you connect with a one-time code can read or change your data.
- **Phone, tablet and computer:** each has its own layout, with keyboard shortcuts on computers (press `?`).
- **Works offline on iPhone:** after a one-time HTTPS setup, the phone keeps its own copy. You log anywhere, and it syncs whenever it can reach the Mac. Edits are merged field by field and the newest one wins, so logging on both devices is safe.

<p>
  <img src="docs/screenshots/training.jpg" alt="Training" width="440">
  <img src="docs/screenshots/body.jpg" alt="Body" width="440">
</p>

## What you need

- A **Mac** to host it. Other computers can run it with `npm start`, but the one-click app is Mac-only.
- **Node.js 20.19 or newer**: get the LTS installer from [nodejs.org](https://nodejs.org).
- Optional: an **iPhone** (any phone browser works, the setup below is written for iPhone), an **Anthropic API key** for the AI features, and a **Strava** account.

## 1. Download and install

Download this repository with **Code › Download ZIP** and unzip it, or use git:

```bash
git clone https://github.com/Daassa05/athlete-os.git ~/athlete-os
cd ~/athlete-os
npm install
```

Keep the folder in your home folder (`~/athlete-os`), **not** on the Desktop or in Documents or Downloads. macOS blocks background apps from those places.

## 2. Install the Mac app

```bash
npm run mac-app
```

This adds **Athlete OS** to Applications and starts a small background server that turns on by itself when you log in. From then on you don't need Terminal. Open the app from Spotlight (⌘ Space, type "Athlete") or drag it to your Dock. macOS may show a "Background Items Added" notice for `node`: that's the server.

To remove it: `npm run mac-app:remove`. Your data stays.

## 3. Make it yours

The app starts with an **example athlete** and four weeks of example data, so the charts aren't empty.

1. **Settings › About you:** your name, age, sex, height and heart rates.
2. **Settings › Targets:** calories, protein, calorie floor and weekly weight-loss rate.
3. **Settings › Clear example data:** removes the example days, weigh-ins and scans.
4. **Plan:** edit or delete the example goals.
5. **Training › Running:** edit the example shoe.

## 4. Put it on your iPhone (works offline)

Run this once on the Mac:

```bash
npm run https
```

It creates a private certificate, used only between your Mac and your phone. The Mac asks for your password once to trust it. Then, on the iPhone:

1. **AirDrop** the file `Athlete OS certificate.crt` from your Desktop to the iPhone.
2. On the iPhone, go to **Settings › Profile Downloaded › Install**.
3. Go to **Settings › General › About › Certificate Trust Settings** and switch on **Athlete OS local certificate**.
4. With the phone on the same network as the Mac, open the address the script printed (`https://Your-Mac.local:5173`) in Safari. Then tap **Share › Add to Home Screen**.
5. Open the new icon while connected and enter the 6-digit code from the Mac: **Settings › Phones and other devices › Show code**. Do this in the home-screen app, not in Safari: iPhones keep their storage separate.

After that the phone app opens anywhere. It syncs whenever the phone can reach the Mac: on the same Wi-Fi, or with the Mac connected to your phone's hotspot. School, work and public Wi-Fi often block devices from reaching each other, and the hotspot always works.

**Skipping the HTTPS setup:** open `http://Your-Mac.local:5173` on the phone instead. Connect it with the code in the same way. It works, but only while the phone can reach the Mac, and barcodes are read from a photo instead of live.

## 5. Calories from a photo (free)

1. Tap **+ › Food › Photo › Copy question and open Claude**.
2. In Claude (a free account is enough), paste the question, add your photo and send.
3. Copy the answer, come back and paste it. Check the amounts, then save.

The photo goes to Claude under your own account and never passes through Athlete OS. Photo estimates are rough, so correct what looks wrong.

## 6. Optional: AI coach

1. Copy `.env.example` to `.env`.
2. Paste your Anthropic API key after `ANTHROPIC_API_KEY=` and save.

The AI turns on within a few seconds; no restart needed. Only the local server reads the key. It is never sent to the browser or stored in the app.

## 7. Optional: Strava

Settings › Strava explains both ways:

- **Free:** on strava.com, go to **Settings › My Account › Download or Delete Your Account › Request your archive**. Download it, then use **Import runs from a file** and pick `activities.csv`. For one new run: **⋯ › Export GPX** on the run's page, then import that file.
- **Automatic (Strava API subscription):** create an app at strava.com/settings/api. Set the Authorization Callback Domain to `localhost`. Put `STRAVA_CLIENT_ID=` and `STRAVA_CLIENT_SECRET=` in `.env`, then click **Connect Strava** in Settings on the Mac.

Importing the same runs twice never doubles them, and a run you typed in yourself gets linked instead. Rides and other sports are skipped.

## Everyday use

- **Morning:** go to **Today › Check in** (sleep, soreness, energy, resting HR), then tick the checklist.
- **Meals:** tap the round **+** button anywhere, or **+** next to a meal in Nutrition. The bookmark icon saves a meal for reuse.
- **Gym:** tap a template, fill kg, reps and RIR for each set, then tap ✓. The rest timer starts by itself. Tap **Finish** and rate the session.
- **Runs:** use **Training › Running › Log run**, or import them from Strava. Load ratio and shoe kilometres update by themselves.
- **Body:** weigh in each morning and watch the 7-day line. Add a scan every second week, at the same time of day, before eating or training.
- **Sunday:** open **Plan** for the weekly review, or ask the coach.

## Your data and backups

- Data lives in the browser on each device and in `data/` on the Mac. Nothing leaves your devices except barcode lookups (Open Food Facts), AI requests if you add a key, and the iCloud copy if you switch it on.
- **Backups:** the Mac saves a full copy in `backups/` every day, and keeps the last 14 days plus one per month for a year. Restore one in **Settings › Your data**; the current state is saved first, so you can undo it.
- **If the data file is ever damaged,** the server restores the newest backup by itself and your devices fill in what they have.
- **iCloud copy:** switch it on in Settings on the Mac to keep the backups in iCloud Drive too. It's off by default.
- **Lost a phone?** Remove it in **Settings › Phones and other devices**. It stops syncing right away, but keeps the copy it already had.
- Everyone who can use your Mac account can open the app there: the Mac itself needs no code.
- **Settings › Export everything** downloads one JSON file with everything, photos included. **Import** restores it.

## Updating

```bash
cd ~/athlete-os && git pull
```

Then open the Athlete OS app: it notices the update, rebuilds and restarts by itself. If you downloaded a ZIP instead, copy the new files over the old folder. Your `data/`, `.env` and certificates aren't in the download, so they stay.

**From version 1:** each phone has to be connected once with a code. It shows a banner, and nothing you logged is lost.

## Commands

| Command | What it does |
|---|---|
| `npm run mac-app` | Installs the Mac app and background server (once) |
| `npm run mac-app:remove` | Removes them (your data stays) |
| `npm run https` | One-time HTTPS setup: offline copy on iPhone, live barcode scanning |
| `npm start` | Runs it in Terminal instead of the Mac app |
| `npm run dev` | Developer mode with live reload |
| `npm run typecheck` | TypeScript check |
| `npm test` | Tests for sync, security, backups, calories and imports (needs Node 22.18 or newer) |

## Built with

Vite, React, TypeScript, Tailwind CSS, Recharts, Framer Motion and Dexie (IndexedDB). A small Node server built into Vite handles sync, backups, Strava and the Anthropic API.

## Disclaimer

Athlete OS is a personal logging tool, not medical advice. Its readiness, calorie and training suggestions are estimates. Talk to a doctor or physio about pain, injuries or health conditions.

## License

MIT. See [LICENSE](LICENSE).
