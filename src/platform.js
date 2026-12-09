// One layer that hides the difference between the native iPhone build (Capacitor)
// and the home-screen web app (PWA). Everything else in the app calls only this file.
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Media } from '@capacitor-community/media';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { App } from '@capacitor/app';
import { Share } from '@capacitor/share';
import { APP } from './config.js';

export const native = Capacitor.isNativePlatform();

/* ---------- key/value storage ---------- */
export const store = {
  async get(k) {
    if (native) return (await Preferences.get({ key: k })).value;
    try { return localStorage.getItem(k); } catch { return null; }
  },
  async set(k, v) {
    if (native) return Preferences.set({ key: k, value: v });
    try { localStorage.setItem(k, v); } catch {}
  },
  async remove(k) {
    if (native) return Preferences.remove({ key: k });
    try { localStorage.removeItem(k); } catch {}
  },
};

/* ---------- image helpers ---------- */
function loadImage(src) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}
// Smaller copy kept inside the app for the gallery and compare slider.
export async function shrink(blob, max = 1400) {
  const url = URL.createObjectURL(blob);
  try {
    const i = await loadImage(url);
    const s = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * s); c.height = Math.round(i.naturalHeight * s);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.85));
  } finally { URL.revokeObjectURL(url); }
}
const blobToBase64 = b => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b);
});

/* ---------- web file picker ---------- */
function pickFile(accept, capture) {
  return new Promise(res => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept; if (capture) inp.setAttribute('capture', capture);
    inp.style.display = 'none';
    let done = false;
    const finish = f => { if (done) return; done = true; inp.remove(); res(f); };
    inp.onchange = () => finish(inp.files[0] || null);
    inp.addEventListener('cancel', () => finish(null));
    document.body.append(inp); inp.click();
  });
}

/* ---------- camera ----------
   Returns { blob, path } or null when the person cancels.
   path is the native file of the full-size original (for the Photos album). */
export async function capture(source) {
  if (native) {
    try {
      const p = await Camera.getPhoto({
        source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
        resultType: CameraResultType.Uri, quality: 90, correctOrientation: true, saveToGallery: false,
      });
      const blob = await (await fetch(p.webPath)).blob();
      return { blob, path: p.path };
    } catch (e) {
      if (/cancel/i.test(String(e?.message || e))) return null;
      throw e;
    }
  }
  const f = await pickFile('image/*', source === 'camera' ? 'user' : null);
  return f ? { blob: f, path: null } : null;
}

/* ---------- Photos album (native) ---------- */
async function albumId() {
  let { albums } = await Media.getAlbums();
  let a = albums.find(x => x.name === APP.album);
  if (!a) {
    await Media.createAlbum({ name: APP.album });
    ({ albums } = await Media.getAlbums());
    a = albums.find(x => x.name === APP.album);
  }
  return a?.identifier;
}
// 'album' | 'photos' | 'failed' | 'web'
export async function saveToAlbum(path) {
  if (!native || !path) return 'web';
  try { await Media.savePhoto({ path, albumIdentifier: await albumId() }); return 'album'; }
  catch (e) {
    try { await Media.savePhoto({ path }); return 'photos'; } catch { return 'failed'; }
  }
}
// Web: hand the photo to the share sheet so it can be saved to Photos (or a Shortcut).
export const canShareFile = () => !native && !!navigator.canShare && navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] });
export async function shareImage(blob, name) {
  const file = new File([blob], name, { type: 'image/jpeg' });
  try { await navigator.share({ files: [file] }); return true; } catch { return false; }
}

/* ---------- app's own photo copies ---------- */
let db = null;
const dbp = native ? Promise.resolve() : new Promise(res => {
  try {
    const r = indexedDB.open('forged', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('ph');
    r.onsuccess = () => { db = r.result; res(); };
    r.onerror = () => res();
  } catch { res(); }
});
const urls = {};
export const photos = {
  async put(key, blob) {
    if (native) {
      await Filesystem.writeFile({ path: `photos/${key}.jpg`, data: await blobToBase64(blob), directory: Directory.Data, recursive: true });
    } else {
      await dbp; if (!db) throw new Error('no storage');
      await new Promise((res, rej) => { const t = db.transaction('ph', 'readwrite'); t.objectStore('ph').put(blob, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
    }
    delete urls[key];
  },
  async url(key) {
    if (!key) return null;
    if (urls[key]) return urls[key];
    if (native) {
      try { const { uri } = await Filesystem.getUri({ path: `photos/${key}.jpg`, directory: Directory.Data }); return (urls[key] = Capacitor.convertFileSrc(uri)); }
      catch { return null; }
    }
    await dbp; if (!db) return null;
    return new Promise(res => {
      const q = db.transaction('ph').objectStore('ph').get(key);
      q.onsuccess = () => res(q.result ? (urls[key] = URL.createObjectURL(q.result)) : null);
      q.onerror = () => res(null);
    });
  },
  async blob(key) {
    const u = await this.url(key); if (!u) return null;
    return (await fetch(u)).blob();
  },
  async remove(key) {
    if (!key) return;
    delete urls[key];
    try {
      if (native) await Filesystem.deleteFile({ path: `photos/${key}.jpg`, directory: Directory.Data });
      else { await dbp; db?.transaction('ph', 'readwrite').objectStore('ph').delete(key); }
    } catch {}
  },
};

/* ---------- reminders ---------- */
export const notify = {
  supported: native,
  async ensure() {
    if (!native) return false;
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted' && p.display !== 'denied') p = await LocalNotifications.requestPermissions();
    return p.display === 'granted';
  },
  // items: [{ id, title, body, at: Date }]
  async replaceAll(items) {
    if (!native) return;
    const p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') return;
    const { notifications } = await LocalNotifications.getPending();
    if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(n => ({ id: n.id })) });
    if (items.length) await LocalNotifications.schedule({
      notifications: items.map(i => ({ id: i.id, title: i.title, body: i.body, schedule: { at: i.at, allowWhileIdle: true } })),
    });
  },
};

/* ---------- feel ---------- */
export const haptic = {
  tap() { native ? Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}) : navigator.vibrate?.(12); },
  success() { native ? Haptics.notification({ type: NotificationType.Success }).catch(() => {}) : navigator.vibrate?.([20, 40, 30]); },
  warn() { native ? Haptics.notification({ type: NotificationType.Warning }).catch(() => {}) : navigator.vibrate?.(40); },
};
export function statusBar(dark) {
  if (native) StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => {});
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = dark ? '#141414' : '#F3F3F1';
}
export function ready() { if (native) SplashScreen.hide().catch(() => {}); }
export function onResume(fn) {
  if (native) App.addListener('appStateChange', s => { if (s.isActive) fn(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) fn(); });
}

/* ---------- backup ---------- */
export async function exportText(name, text) {
  if (native) {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, url: uri });
    return;
  }
  const blob = new Blob([text], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch {} }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export async function importText() {
  const f = await pickFile('application/json,.json', null);
  return f ? f.text() : null;
}
