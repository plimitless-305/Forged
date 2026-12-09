# Forged

A personal 75-day challenge app. Each person installs their own copy on their phone: set your name, your daily list (up to 12 tasks) and when your day ends (midnight to 3 AM). Check things off, take a progress picture, and watch the 75 grid turn red. Miss a day and the app asks you to be honest with yourself.

Everything stays on the phone. There is no account and no server.

## How it runs

- **Home-screen web app (current).** Open the site in Safari on iPhone, tap Share, then **Add to Home Screen**. It runs full screen and works offline. Data lives in the app's own storage on the phone; progress pictures can be sent to the **Forged** album through the share sheet (the "Save to Forged" Shortcut) or Save Image.
- **Native iPhone build (later, optional).** The same code is ready to wrap with Capacitor 8 (`capacitor.config.json`). In the native build, photos save straight to a **Forged** album in Photos and reminders become real notifications. This needs the Apple Developer Program for anything longer than a 7-day install.

`src/platform.js` is the only file that knows which of the two it is running in.

## Develop

```sh
npm install
npm run dev        # local dev server
npm run build      # static site in dist/ (relative paths, host anywhere)
```

In a desktop browser console, `forged.shift(1)` moves your start date back one day so you can test the day rollover and the honesty check.

## Where things are

| File | What it does |
| --- | --- |
| `src/config.js` | App name, wordmark, Photos album name |
| `src/main.js` | Screens, the daily list, the clock (rollover, honesty check, finish) |
| `src/days.js` | Day maths, including the day-end time |
| `src/platform.js` | Storage, camera, photos, reminders, backup for web and native |
| `src/style.css` | The look: Bebas Neue + Barlow, black, white and red `#E3242B` |
| `vite.config.js` | Build and the offline/home-screen setup (manifest, service worker) |

## Backups

Settings has **Save backup** and **Restore backup** (a small JSON file of your list, days and notes). Save one now and then, especially before deleting the app or switching phones. Photos are not in the backup; keep them in your Photos album.
