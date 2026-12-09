// The app's name lives here (and in vite.config.js manifest for the home screen label).
export const APP = {
  name: 'Forged',           // shown in copy
  mark: 'FORGED',           // wordmark under the diamond
  album: 'Forged',          // Photos album that progress pictures are saved into
};
export const DAYS = 75;
export const MAX_TASKS = 12;

// iPhone Shortcuts the app hands work to (a web app can't write to Photos albums or Clock itself).
// link: an iCloud share link (https://www.icloud.com/shortcuts/...). When it's set, the setup guide
// shows a one-tap "Add shortcut" button; when it's empty, it shows the steps to build it by hand.
export const SHORTCUTS = {
  photo: { name: 'Save to Forged', link: '' },
  reminder: { name: 'Forged Reminder', link: '' },
};
