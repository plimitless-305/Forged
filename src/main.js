import '@fontsource/bebas-neue/400.css';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import './style.css';
import { APP, DAYS, MAX_TASKS, SHORTCUTS } from './config.js';
import { add, ymd, parse, fmt, t12, logicalDate, dayNumber, dayEnd, reminderAt } from './days.js';
import { native, store, capture, shrink, saveToAlbum, canShareFile, shareImage, photos, notify, haptic, statusBar, ready, onResume, exportText, importText } from './platform.js';

const CORE = [['w1', '45 Minute Workout', 'dumb'], ['w2', '45 Minute Outdoor Workout', 'sun'], ['ph', 'Take Progress Picture', 'cam'], ['rd', '10 Pages of Reading', 'book'], ['wa', 'Drink 1 Gallon of Water', 'drop'], ['dt', 'Follow Your Diet', 'apple'], ['nc', 'No Cheat Meals or Alcohol', 'no']]
  .map(([id, n, ic]) => ({ id, n, ic, photo: id === 'ph' }));
const ICON = { dumb: '<path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/>', sun: '<circle cx="12" cy="9" r="4"/><path d="M12 1v2M4 9H2M22 9h-2M5 3l1.5 1.5M19 3l-1.5 1.5M5 21l3-5M10 22l2-5M15 21l2-5"/>', cam: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6l1.5-2h5L16 6"/>', book: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14"/>', drop: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>', apple: '<path d="M12 7c-4-3-8 0-7 5s4 9 7 8c3 1 6-3 7-8s-3-8-7-5zM12 7c0-2 1-4 3-4"/>', no: '<path d="M7 3h10l-1 9a4 4 0 0 1-8 0zM12 16v5M8 21h8M4 4l16 16"/>', dia: '<path d="M12 3l7 9-7 9-7-9z" fill="#E3242B" stroke="none"/>' };
const ENDS = [['00:00', '12:00 AM (midnight)'], ['01:00', '1:00 AM'], ['02:00', '2:00 AM'], ['03:00', '3:00 AM']];
const KEY = 'forged-v1';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const endLabel = e => (ENDS.find(x => x[0] === e) || ENDS[0])[1].replace(' (midnight)', '');

/* ---------- state ---------- */
let S = null, screen = 'today', ptab = 'run', modalOpen = false, preStart = false;
const rec = n => S.days[n] || (S.days[n] = { t: {}, note: '', photo: null, done: false });
const live = n => { const r = S.days[n]; return !!r && S.tasks.every(t => r.t[t.id]); };
const isDone = n => (n === S.day && !S.finished ? live(n) : !!S.days[n]?.done);
const dateOf = n => add(parse(S.start), n - 1);
const count = n => { const r = S.days[n]; return r ? S.tasks.filter(t => r.t[t.id]).length : 0; };
const photoTask = () => S.tasks.find(t => t.photo);
const doneCount = () => (S.finished ? DAYS : S.day - 1 + (isDone(S.day) ? 1 : 0));

let saveT;
function save() {
  if (S) { const r = S.days[S.day]; if (r && !S.finished) r.done = live(S.day); }
  return store.set(KEY, JSON.stringify(S)).finally(() => { clearTimeout(saveT); saveT = setTimeout(syncReminders, 600); });
}
async function load() {
  try { S = JSON.parse(await store.get(KEY)); } catch { S = null; }
  if (S && (!S.tasks || !S.start)) S = null;
}

/* ---------- small UI helpers ---------- */
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => (t.style.opacity = 0), 2600); }
function sheet(html, mid) {
  close();
  const s = document.createElement('div');
  s.className = 'scrim' + (mid ? ' mid' : '');
  s.innerHTML = html;
  s.onclick = e => { if (e.target === s && !mid) close(); };
  document.body.append(s);
  return s;
}
function close() { document.querySelectorAll('.scrim').forEach(s => s.remove()); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modalOpen) close(); });

/* ---------- setup + settings (one form) ---------- */
let draft;
const newDraft = () => ({ name: '', end: '00:00', startWhen: 'today', tasks: CORE.map(t => ({ ...t })) });
function formHTML(edit) {
  return `<div class="f"><label for="fn">YOUR NAME</label><input type="text" id="fn" maxlength="30" autocomplete="given-name" autocapitalize="words" value="${esc(draft.name)}" placeholder="First name"></div>
  <div class="f"><span class="lbl">YOUR DAILY TASKS</span><ul class="tl" id="ftl">${draft.tasks.map((t, i) => `<li><i></i><input type="text" data-i="${i}" maxlength="40" value="${esc(t.n)}" aria-label="Task ${i + 1}" placeholder="New task"><button type="button" class="x" data-x="${i}" aria-label="Remove ${esc(t.n || 'task')}">×</button></li>`).join('')}</ul>
  <button type="button" class="add" id="fadd">+ Add your own task</button><div class="small">Rename, remove or add up to ${MAX_TASKS}. The progress picture task keeps its camera.</div></div>
  <div class="f"><label for="fe">YOUR DAY ENDS AT</label><select id="fe">${ENDS.map(([v, l]) => `<option value="${v}"${v === draft.end ? ' selected' : ''}>${l}</option>`).join('')}</select><div class="small">Anything not checked off by then counts as missed.</div></div>
  ${edit ? '' : `<div class="f"><span class="lbl">DAY 1 IS</span><div class="seg"><input type="radio" name="sw" id="sw1" value="today"${draft.startWhen === 'today' ? ' checked' : ''}><label for="sw1">Today</label><input type="radio" name="sw" id="sw2" value="tomorrow"${draft.startWhen === 'tomorrow' ? ' checked' : ''}><label for="sw2">Tomorrow</label></div></div>`}
  <button class="go" type="submit">${edit ? 'SAVE' : 'START'}</button><div class="err" id="ferr" role="alert"></div>
  ${edit ? `<hr class="hr"><span class="lbl" style="font:400 24px/1 var(--disp)">BACKUP</span><p class="small" style="margin:6px 0 10px">Your list, days and notes live only on this phone. Save a backup now and then (photos stay in your Photos app).</p>
  <div class="btns" style="justify-content:flex-start"><button type="button" class="btn o" id="fexp">Save backup</button><button type="button" class="btn o" id="fimp">Restore backup</button></div>
  ${native ? '' : '<hr class="hr"><span class="lbl" style="font:400 24px/1 var(--disp)">PHONE SETUP</span><p class="small" style="margin:6px 0 10px">Home Screen icon, Forged photo album, and the shortcuts for photos and reminders.</p><div class="btns" style="justify-content:flex-start"><button type="button" class="btn o" id="fprep">Open phone setup</button></div>'}
  <hr class="hr"><div class="btns" style="justify-content:flex-start"><button type="button" class="btn o" id="frestart" style="color:#ff8080">Start over at Day 1</button></div>` : ''}`;
}
function bindForm(form, edit) {
  form.innerHTML = formHTML(edit);
  form.oninput = e => {
    const el = e.target;
    if (el.id === 'fn') draft.name = el.value;
    else if (el.dataset.i) draft.tasks[+el.dataset.i].n = el.value;
    else if (el.id === 'fe') draft.end = el.value;
    else if (el.name === 'sw') draft.startWhen = el.value;
  };
  form.onchange = form.oninput;
  form.onclick = async e => {
    const el = e.target.closest('button'); if (!el) return;
    if (el.dataset.x != null) { draft.tasks.splice(+el.dataset.x, 1); bindForm(form, edit); }
    else if (el.id === 'fadd') {
      if (draft.tasks.length >= MAX_TASKS) { form.querySelector('#ferr').textContent = MAX_TASKS + ' tasks is the limit.'; return; }
      draft.tasks.push({ id: 'c' + Date.now().toString(36), n: '', ic: 'dia' });
      bindForm(form, edit);
      const ins = form.querySelectorAll('#ftl input'); ins[ins.length - 1].focus();
    }
    else if (el.id === 'frestart') confirmRestart();
    else if (el.id === 'fexp') backup();
    else if (el.id === 'fimp') restore();
    else if (el.id === 'fprep') { close(); location.hash = 'phone'; }
  };
  form.onsubmit = e => {
    e.preventDefault();
    draft.name = draft.name.trim();
    draft.tasks = draft.tasks.map(t => ({ ...t, n: t.n.trim() })).filter(t => t.n);
    const er = form.querySelector('#ferr');
    if (!draft.name) { er.textContent = 'Add your name first.'; form.querySelector('#fn').focus(); return; }
    if (!draft.tasks.length) { er.textContent = 'Keep at least one task.'; bindForm(form, edit); return; }
    if (edit) {
      const endChanged = draft.end !== S.end;
      S.name = draft.name; S.tasks = draft.tasks; S.end = draft.end;
      for (const id of Object.keys(S.rem)) if (!S.tasks.some(t => t.id === id)) delete S.rem[id];
      save(); close(); render(); toast(endChanged ? 'Saved. Your day now ends at ' + endLabel(S.end) + '.' : 'Saved');
    } else {
      const L = logicalDate(new Date(), draft.end);
      const start = draft.startWhen === 'tomorrow' ? add(L, 1) : L;
      S = { v: 1, name: draft.name, tasks: draft.tasks, end: draft.end, start: ymd(start), day: 1, run: 1, rem: {}, runs: [], days: {}, created: Date.now() };
      save(); screen = native ? 'today' : 'phone'; location.hash = screen; render();
      if (native) toast(draft.startWhen === 'tomorrow' ? 'All set. Day 1 is tomorrow, ' + S.name + '.' : 'Day 1. Let\'s go, ' + S.name + '.');
      if (native) notify.ensure().then(syncReminders);
    }
  };
}
$('#gear').onclick = () => {
  draft = { name: S.name, end: S.end, tasks: S.tasks.map(t => ({ ...t })) };
  const s = sheet(`<div class="sheet dark" role="dialog" aria-label="Settings"><h3>SETTINGS</h3><form id="sf" style="margin-top:14px" novalidate></form></div>`);
  bindForm(s.querySelector('#sf'), true);
};
function confirmRestart() {
  modalOpen = true;
  const s = sheet(`<div class="modal" role="alertdialog" aria-labelledby="rq"><h3 id="rq">START OVER?</h3><p>Your current run of ${doneCount()} day${doneCount() === 1 ? '' : 's'} ends and today becomes Day 1.</p><div class="btns"><button class="btn o" id="rn">Cancel</button><button class="btn k" id="ry">Start over</button></div></div>`, true);
  s.querySelector('#rn').onclick = () => { modalOpen = false; close(); };
  s.querySelector('#ry').onclick = () => { modalOpen = false; close(); restart('Restarted by choice', doneCount(), new Date()); };
}

/* ---------- backup ---------- */
async function backup() {
  try { await exportText(`forged-backup-${ymd(new Date())}.json`, JSON.stringify({ app: 'forged', saved: new Date().toISOString(), state: S })); }
  catch { toast('Backup could not be saved'); }
}
async function restore() {
  const text = await importText(); if (!text) return;
  try {
    const j = JSON.parse(text), st = j.state;
    if (j.app !== 'forged' || !st?.tasks || !st?.start) throw 0;
    S = st; await save(); close(); render(); tick(); toast('Backup restored');
  } catch { toast('That file is not a Forged backup'); }
}

/* ---------- today ---------- */
function renderToday() {
  const fin = !!S.finished;
  $('#markT').textContent = APP.mark;
  $('#todayBody').hidden = fin; $('#fin').hidden = !fin;
  if (fin) return renderFinished();
  const r = rec(S.day), done = isDone(S.day);
  $('#dayT').textContent = 'DAY ' + S.day;
  $('#dateT').textContent = fmt(dateOf(S.day));
  $('#stamp').hidden = !done;
  const prepLeft = !native && prepSteps().some(x => !x.ok);
  $('#banner').hidden = !preStart && !prepLeft;
  $('#banner').classList.toggle('tap', !preStart && prepLeft);
  $('#bannerT').textContent = preStart ? 'Day 1 starts ' + fmt(dateOf(1), { weekday: 'long' }) + '. Rest up, it starts for real tomorrow.'
    : 'Finish getting your phone ready: photo album and reminders. Tap here.';
  $('#list').classList.toggle('wait', preStart);
  $('#list').innerHTML = S.tasks.map(t => {
    const rm = S.rem[t.id], on = !!r.t[t.id];
    return `<li class="row${on ? ' done' : ''}" data-id="${esc(t.id)}">
    <button class="chk" data-a="chk" aria-pressed="${on}" aria-label="${esc(t.n)}"><span><svg><use href="#i-check"/></svg></span></button>
    <div><div class="tname">${esc(t.n)}</div><button class="rem" data-a="rem"><svg><use href="#i-${rm ? 'alarmset' : 'alarm'}"/></svg>${rm ? t12(rm) : 'Add Reminder'}</button></div>
    ${t.photo ? `<button class="cam" data-a="cam" aria-label="${r.photo ? 'View progress picture' : 'Take progress picture'}">${r.photo ? '<img class="thumb" id="tth" alt="">' : '<svg><use href="#i-cam"/></svg>'}</button>` : '<span></span>'}</li>`;
  }).join('');
  if (r.photo) photos.url(r.photo).then(u => { const im = $('#tth'); if (im && u) im.src = u; });
  const n = $('#note'); if (document.activeElement !== n) n.value = r.note || '';
}
$('#list').onclick = e => {
  const b = e.target.closest('[data-a]'); if (!b || preStart) return;
  const id = b.closest('.row').dataset.id, a = b.dataset.a, t = S.tasks.find(x => x.id === id), r = rec(S.day);
  if (a === 'chk') {
    if (t.photo && !r.photo && !r.t[id]) { photoSheet(); return; }
    toggle(id);
  } else if (a === 'cam') { r.photo ? viewPhoto(S.day, true) : photoSheet(); }
  else if (a === 'rem') remSheet(t);
};
function toggle(id, force) {
  const r = rec(S.day), was = isDone(S.day);
  r.t[id] = force ?? !r.t[id];
  save(); render();
  const row = [...document.querySelectorAll('.row')].find(x => x.dataset.id === id);
  if (row && r.t[id]) { row.classList.add('pop'); haptic.tap(); }
  if (!was && isDone(S.day)) {
    const s = $('#stamp'); s.classList.remove('slam'); void s.offsetWidth; s.classList.add('slam');
    haptic.success();
    toast(S.day === DAYS ? 'Day 75. You did it, ' + S.name + '.' : 'Day ' + S.day + ' done. See you tomorrow.');
  }
}
const remLink = (t, hm) => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUTS.reminder.name)}&input=text&text=${encodeURIComponent(hm + '|' + APP.name + ': ' + t.n)}`;
function remSheet(t) {
  const cur = S.rem[t.id] || '', ready = native || S.prep?.reminder;
  const s = sheet(`<div class="sheet" role="dialog" aria-label="Reminder"><h3>REMINDER</h3><div>${esc(t.n)}</div><input type="time" id="rt" value="${cur || '07:00'}">
    ${native ? '' : ready ? `<p class="tip" style="margin:-6px 0 14px">This adds a daily alarm called “${esc(APP.name)}: ${esc(t.n)}” to your Clock app.</p>`
      : `<p class="tip" style="margin:-6px 0 14px">Set up the <b>${esc(SHORTCUTS.reminder.name)}</b> shortcut once, and this button adds a daily alarm to your Clock app.</p>`}
    <div class="stack">${native ? '<button class="btn k w" id="rs">Save</button>' : ready ? '<button class="btn r w" id="rs">Add to Clock</button>'
      : '<button class="btn r w" id="rsetup">Set up reminders</button><button class="btn o w" id="rs">Just save the time</button>'}
    ${cur ? '<button class="btn o w" id="rx">Remove</button>' : ''}</div></div>`);
  s.querySelector('#rs').onclick = async () => {
    const v = s.querySelector('#rt').value; if (!v) return;
    S.rem[t.id] = v; await save(); close(); render();
    if (native) { const ok = await notify.ensure(); toast(ok ? 'Reminder set for ' + t12(v) : 'Turn on notifications for Forged in Settings to get reminders'); }
    else if (ready) { if (cur && cur !== v) toast('Delete the old ' + t12(cur) + ' alarm in Clock'); location.href = remLink(t, v); }
    else toast('Time saved: ' + t12(v));
  };
  const su = s.querySelector('#rsetup'); if (su) su.onclick = () => { close(); location.hash = 'phone'; };
  const x = s.querySelector('#rx'); if (x) x.onclick = () => { delete S.rem[t.id]; save(); close(); render(); if (!native && S.prep?.reminder) toast('Also delete the ' + t12(cur) + ' alarm in your Clock app'); };
}
let nt;
$('#note').oninput = e => {
  rec(S.day).note = e.target.value; clearTimeout(nt); $('#saved').textContent = '';
  nt = setTimeout(() => { save(); $('#saved').textContent = 'Saved'; }, 500);
};

/* ---------- progress pictures ---------- */
function photoSheet() {
  const s = sheet(`<div class="sheet" role="dialog" aria-label="Progress picture"><h3>PROGRESS PICTURE</h3><div class="sub">Day ${S.day}. Same spot, same light, every day.</div>
    <div class="stack"><button class="btn r w" id="pcam">Take photo</button><button class="btn o w" id="plib">Choose from library</button></div></div>`);
  s.querySelector('#pcam').onclick = () => { close(); takePhoto('camera'); };
  s.querySelector('#plib').onclick = () => { close(); takePhoto('library'); };
}
async function takePhoto(source) {
  let shot;
  try { shot = await capture(source); } catch { toast('The camera could not open. Check camera access for Forged in Settings.'); return; }
  if (!shot) return;
  try {
    const small = await shrink(shot.blob);
    const r = rec(S.day), old = r.photo, key = `r${S.run}-d${S.day}-${Date.now().toString(36)}`;
    await photos.put(key, small);
    r.photo = key;
    if (old) photos.remove(old);
    const pt = photoTask();
    if (pt && !r.t[pt.id]) toggle(pt.id, true); else { await save(); render(); }
    if (native) {
      if (source === 'camera') {
        const where = await saveToAlbum(shot.path);
        toast(where === 'album' ? 'Saved to your ' + APP.album + ' album' : where === 'photos' ? 'Saved to Photos' : 'Saved in Forged (Photos access is off)');
      } else toast('Progress picture saved');
    } else {
      toast('Progress picture saved');
      if (canShareFile()) savedSheet(shot.blob);
    }
  } catch { toast('That photo could not be read. Try a JPEG or PNG.'); }
}
// Web only: offer to send the full-size photo to the share sheet ("Save to Forged" Shortcut or Save Image).
function savedSheet(blob) {
  const url = URL.createObjectURL(blob);
  const s = sheet(`<div class="sheet" role="dialog" aria-label="Save to Photos"><h3>DAY ${S.day} SAVED</h3><div class="sub">Keep a copy in your ${esc(APP.album)} album too.</div>
    <img class="shot" src="${url}" alt="Progress picture, day ${S.day}">
    <div class="stack"><button class="btn r w" id="sv">Save to ${esc(APP.album)} album</button><button class="btn o w" id="sk">Not now</button></div>
    <p class="tip">${S.prep?.photo ? `In the share sheet, scroll down and tap <b>${esc(SHORTCUTS.photo.name)}</b>.` : `In the share sheet, tap <b>Save Image</b>. To land it in your ${esc(APP.album)} album instead, set up the <b>${esc(SHORTCUTS.photo.name)}</b> shortcut in Settings, Phone setup.`}</p></div>`);
  const done = () => { URL.revokeObjectURL(url); close(); };
  s.querySelector('#sv').onclick = async () => { const ok = await shareImage(blob, `${APP.name}-Day-${S.day}.jpg`); done(); if (ok) toast('Sent to Photos'); };
  s.querySelector('#sk').onclick = done;
}
async function viewPhoto(n, canRetake) {
  const key = S.days[n]?.photo, u = await photos.url(key);
  const s = sheet(`<div class="sheet"><h3>DAY ${n}</h3><div>${fmt(dateOf(n))}</div>${u ? `<img class="big" src="${u}" alt="Progress picture, day ${n}">` : '<p class="sub">This photo is no longer on this phone.</p>'}
    <div class="btns" style="margin-top:14px">${u && canShareFile() ? '<button class="btn o" id="share">Save to Photos</button>' : ''}${canRetake ? '<button class="btn o" id="retake">Retake</button>' : ''}</div></div>`);
  const b = s.querySelector('#retake'); if (b) b.onclick = () => { close(); photoSheet(); };
  const sh = s.querySelector('#share'); if (sh) sh.onclick = async () => { const bl = await photos.blob(key); if (bl) shareImage(bl, `${APP.name}-Day-${n}.jpg`); };
}

/* ---------- finished ---------- */
function renderFinished() {
  $('#dayT').textContent = 'DAY 75'; $('#dateT').textContent = fmt(dateOf(DAYS));
  $('#stamp').hidden = false; $('#banner').hidden = true;
  $('#fin').innerHTML = `<div class="big75">75</div><h2>FORGED, ${esc(S.name.toUpperCase())}.</h2>
    <p>75 days straight, ${fmt(parse(S.start), { month: 'short', day: 'numeric' })} to ${fmt(dateOf(DAYS), { month: 'short', day: 'numeric' })}. Nobody can take that from you.</p>
    <div class="btns"><button class="btn o" id="fprog">See your progress</button><button class="btn k" id="fnew">Start a new 75</button></div>`;
  $('#fprog').onclick = () => { location.hash = 'progress'; ptab = 'photos'; };
  $('#fnew').onclick = () => restart('Finished all 75', DAYS, dateOf(DAYS), true);
}

/* ---------- progress ---------- */
function renderProgress() {
  $('#av').textContent = S.name[0].toUpperCase(); $('#pname').textContent = S.name;
  $('#pend').textContent = 'Day ends: ' + endLabel(S.end);
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === ptab));
  for (const t of ['run', 'past', 'photos']) $('#p-' + t).hidden = t !== ptab;
  $('#g75').innerHTML = Array.from({ length: DAYS }, (_, k) => {
    const n = k + 1, d = isDone(n), now = n === S.day && !S.finished && !preStart;
    return d || n < S.day ? `<button class="${d ? 'd' : ''}${now ? ' now' : ''}" data-n="${n}" aria-label="Day ${n}${d ? ', done' : ''}">${n}</button>` : `<span class="${now ? 'now' : ''}">${n}</span>`;
  }).join('');
  $('#rules').innerHTML = S.tasks.map(t => `<li><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[t.ic] || ICON.dia}</svg>${esc(t.n)}</li>`).join('');
  const cur = preStart ? 0 : doneCount();
  $('#runs').innerHTML = `<li><b>${cur}</b><span>This run · ${cur} day${cur === 1 ? '' : 's'} done</span><small>${preStart ? 'Starts' : 'Started'} ${fmt(parse(S.start))}</small></li>` +
    (S.runs.length ? S.runs.slice().reverse().map(r => `<li><b style="color:${r.won ? 'var(--red)' : '#888'}">${r.len}</b><span>${r.len} day${r.len === 1 ? '' : 's'} · ended ${fmt(parse(r.end))}</span><small>${esc(r.why)}</small></li>`).join('')
      : '<li style="display:block;border:0"><p class="empty">No previous runs. Keep it that way.</p></li>');
  if (ptab === 'photos') renderPhotos();
}
$('.tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { ptab = b.dataset.t; renderProgress(); } };
$('#g75').onclick = e => { const b = e.target.closest('[data-n]'); if (b) dayDetail(+b.dataset.n); };
async function dayDetail(n) {
  const r = S.days[n] || { t: {}, note: '' }, u = await photos.url(r.photo);
  sheet(`<div class="sheet dd" role="dialog" aria-label="Day ${n}"><h3>DAY ${n}</h3><div>${fmt(dateOf(n), { weekday: 'long', month: 'long', day: 'numeric' })} · ${count(n)} of ${S.tasks.length}</div><ul>${S.tasks.map(t => `<li class="${r.t[t.id] ? '' : 'x'}"><i>${r.t[t.id] ? '✓' : '–'}</i>${esc(t.n)}</li>`).join('')}</ul>${u ? `<img src="${u}" alt="Progress picture, day ${n}">` : ''}${r.note ? `<blockquote>${esc(r.note)}</blockquote>` : ''}</div>`);
}
const photoDays = () => Object.keys(S.days).map(Number).filter(n => S.days[n].photo).sort((a, b) => a - b);
async function renderPhotos() {
  const ds = photoDays(), sa = $('#sa'), sb = $('#sb');
  if (!ds.length) { $('#cmp').hidden = $('#pick').hidden = true; $('#pg').innerHTML = '<p class="empty" style="grid-column:1/-1">No photos yet. Your first one goes on the Today screen.</p>'; return; }
  $('#cmp').hidden = $('#pick').hidden = false;
  const opt = sel => ds.map(n => `<option value="${n}"${n === sel ? ' selected' : ''}>Day ${n}</option>`).join('');
  const a = ds.includes(+sa.value) ? +sa.value : ds[0], b = ds.includes(+sb.value) ? +sb.value : ds[ds.length - 1];
  sa.innerHTML = opt(a); sb.innerHTML = opt(b);
  const [ua, ub] = await Promise.all([photos.url(S.days[a].photo), photos.url(S.days[b].photo)]);
  $('#ca').src = ua || ''; $('#cb').src = ub || ''; $('#cla').textContent = 'DAY ' + a; $('#clb').textContent = 'DAY ' + b;
  const us = await Promise.all(ds.map(n => photos.url(S.days[n].photo)));
  $('#pg').innerHTML = ds.map((n, k) => `<button data-n="${n}" aria-label="Day ${n} photo"><img src="${us[k] || ''}" alt="" loading="lazy"><span>${n}</span></button>`).join('');
}
$('#sa').onchange = $('#sb').onchange = renderPhotos;
$('#cx').oninput = e => $('#cmp').style.setProperty('--x', e.target.value + '%');
$('#pg').onclick = e => { const b = e.target.closest('[data-n]'); if (b) viewPhoto(+b.dataset.n); };

/* ---------- phone setup guide (web app) ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const scBuild = {
  photo: () => `<ol><li>Tap <b>Open Shortcuts</b>. A new, empty shortcut opens.</li><li>Tap its name at the top and call it <b>${esc(SHORTCUTS.photo.name)}</b>.</li>
    <li>Tap <b>ⓘ</b> (or the down arrow by the name), turn on <b>Show in Share Sheet</b>, and set it to receive <b>Images</b> only.</li>
    <li>Search the actions for <b>Save to Photo Album</b>, add it, and pick the <b>${esc(APP.album)}</b> album. Tap Done.</li></ol>`,
  reminder: () => `<ol><li>Tap <b>Open Shortcuts</b> and call the new shortcut <b>${esc(SHORTCUTS.reminder.name)}</b>.</li>
    <li>Tap <b>ⓘ</b>, turn on <b>Show in Share Sheet</b>, and set it to receive <b>Text</b> only. That gives it a <b>Shortcut Input</b>.</li>
    <li>Add <b>Split Text</b>: split <b>Shortcut Input</b> by <b>Custom</b>, and type a <b>|</b> (the straight bar).</li>
    <li>Add <b>Get Item from List</b>: <b>First Item</b> from <b>Split Text</b>.</li>
    <li>Add another <b>Get Item from List</b>: tap its list, pick <b>Split Text</b>, and choose <b>Last Item</b>.</li>
    <li>Add <b>Create Alarm</b>: Time = the first <b>Item from List</b>, Label = the second <b>Item from List</b>, Repeat = every day. Tap Done.</li></ol>`,
};
function prepSteps() {
  const P = S.prep || {}, sa = standalone();
  const sc = (k, why) => {
    const c = SHORTCUTS[k];
    return { k, t: `Add the ${c.name} shortcut`, ok: !!P[k], why,
      body: c.link ? '' : scBuild[k](),
      acts: [c.link ? ['Add shortcut', c.link] : ['Open Shortcuts', 'shortcuts://create-shortcut']] };
  };
  return [
    { k: 'home', t: 'Put Forged on your Home Screen', ok: sa || !!P.home,
      why: sa ? 'Done. You opened Forged from its icon.' : 'Open this page in Safari, tap <b>Share</b>, then <b>Add to Home Screen</b>, then <b>Add</b>. Always open Forged from that icon, so your days stay on this phone.', acts: [] },
    { k: 'album', t: `Make a ${APP.album} album in Photos`, ok: !!P.album,
      why: `Your progress pictures go here, apart from the rest of your photos. In Photos, open <b>Albums</b>, tap <b>+</b>, then <b>New Album</b>, and name it <b>${esc(APP.album)}</b>.`, acts: [['Open Photos', 'photos-redirect://']] },
    sc('photo', `After each progress picture, Forged hands it to this shortcut, which files it in your ${esc(APP.album)} album.`),
    sc('reminder', 'Web apps can\'t set alarms by themselves. When you tap Add Reminder on a task, Forged hands the time to this shortcut, which adds a daily alarm to your Clock app.'),
  ];
}
function renderPrep() {
  const st = prepSteps(), left = st.filter(x => !x.ok).length;
  $('#prep').innerHTML = `<div class="prep-h"><svg width="56" height="67"><use href="#diamond"/></svg><h1>GET YOUR PHONE READY</h1><p>${left ? `Four quick things so photos and reminders land in the right place. ${left} to go.` : 'All set. Your phone is ready.'}</p></div>
  <ol class="steps">${st.map((x, i) => `<li class="step${x.ok ? ' ok' : ''}"><span class="num"><span>${x.ok ? '✓' : i + 1}</span></span>
    <h2>${esc(x.t)}</h2><div class="why">${x.why}</div>${x.body ? `<div>${x.body}</div>` : '<div></div>'}
    <div class="acts" style="grid-column:2">${x.acts.map(([l, h]) => `<a class="btn o" href="${esc(h)}"${h.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(l)}</a>`).join('')}
    ${x.k === 'home' && standalone() ? '' : `<button class="btn ${x.ok ? 'done' : 'o'}" data-ok="${x.k}" aria-pressed="${x.ok}">${x.ok ? 'Done ✓' : 'Mark done'}</button>`}</div></li>`).join('')}</ol>
  <div class="prep-foot"><button class="go" id="prepGo">${left ? 'FINISH LATER' : 'GO TO TODAY'}</button></div>`;
}
$('#prep').onclick = e => {
  const ok = e.target.closest('[data-ok]');
  if (ok) { S.prep = S.prep || {}; S.prep[ok.dataset.ok] = !S.prep[ok.dataset.ok]; if (S.prep[ok.dataset.ok]) haptic.tap(); save(); renderPrep(); return; }
  if (e.target.closest('#prepGo')) {
    location.hash = 'today';
    toast(preStart ? 'All set. Day 1 is tomorrow, ' + S.name + '.' : 'Day ' + S.day + '. Let\'s go, ' + S.name + '.');
  }
};
$('#banner').onclick = () => { if (!preStart) location.hash = 'phone'; };
$('#gateSkip').onclick = () => { sessionStorage.setItem('forged-skip-install', '1'); render(); };

/* ---------- routing ---------- */
function render() {
  const setup = !S;
  $('#s-boot').hidden = true;
  $('#s-setup').hidden = !setup;
  $('#s-today').hidden = setup || screen !== 'today';
  $('#s-progress').hidden = setup || screen !== 'progress';
  $('#s-prep').hidden = setup || screen !== 'phone';
  document.body.classList.toggle('light', !setup && screen === 'today');
  statusBar(true);
  if (!setup) preStart = !S.finished && dayNumber(S.start, S.end) < 1;
  if (setup) {
    const gate = !native && isIOS && !standalone() && !sessionStorage.getItem('forged-skip-install');
    $('#gate').hidden = !gate; $('#setupBody').hidden = gate;
    if (gate) return;
    if (!draft) draft = newDraft(); if (!$('#setupForm').innerHTML) bindForm($('#setupForm'), false); return; }
  screen === 'today' ? renderToday() : screen === 'phone' ? renderPrep() : renderProgress();
}
const route = () => (location.hash === '#progress' ? 'progress' : location.hash === '#phone' && !native ? 'phone' : 'today');
function go() { screen = route(); if (!modalOpen) close(); render(); scrollTo(0, 0); }
$('#toProgress').onclick = () => { location.hash = 'progress'; };
$('#toToday').onclick = () => { location.hash = 'today'; };
addEventListener('hashchange', go);

/* ---------- the clock: new days, misses, the finish ---------- */
function restart(why, len, endDate, won) {
  S.runs.push({ len, start: S.start, end: ymd(endDate), why, won: !!won });
  S.start = ymd(logicalDate(new Date(), S.end));
  S.day = 1; S.run++; S.days = {}; delete S.finished;
  preStart = false;
  save(); ptab = 'run'; close(); location.hash = 'today'; render();
  toast(won ? 'New 75. Day 1.' : 'Day 1. Fresh start.');
}
function advance(today) {
  if (today > DAYS) { S.day = DAYS; S.finished = ymd(new Date()); }
  else S.day = today;
  save(); render();
}
function tick() {
  if (!S || modalOpen || S.finished) return;
  const today = dayNumber(S.start, S.end);
  const was = preStart; preStart = today < 1;
  if (today > S.day) {
    const last = Math.min(today - 1, DAYS), missed = [];
    for (let n = S.day; n <= last; n++) if (!isDone(n)) missed.push(n);
    if (missed.length) return honesty(missed, today);
    advance(today);
    if (S.finished) haptic.success(); else toast('Day ' + S.day + '. Let\'s go.');
  } else if (was !== preStart) render();
}
function honesty(missed, today) {
  modalOpen = true; haptic.warn();
  const first = missed[0], lastM = missed[missed.length - 1];
  const which = missed.length === 1 ? `Day ${first} isn't` : `Days ${first} to ${lastM} aren't`;
  const s = sheet(`<div class="modal" role="alertdialog" aria-labelledby="hq"><h3 id="hq">BE HONEST WITH YOURSELF</h3><p>${which} fully checked off. Did you actually do everything? If not, own it and start again at Day 1. If you did, keep going and the missing checks will be filled in.</p><div class="btns"><button class="btn o" id="hr">Start over</button><button class="btn k" id="hk">Keep going</button></div></div>`, true);
  s.querySelector('#hk').onclick = () => {
    for (const n of missed) { const r = rec(n); S.tasks.forEach(t => (r.t[t.id] = true)); r.done = true; }
    modalOpen = false; close(); advance(today);
    toast(S.finished ? 'All 75 done.' : 'Day ' + S.day + '. Keep going.');
  };
  s.querySelector('#hr').onclick = () => { modalOpen = false; close(); restart('Missed day ' + first, first - 1, dateOf(first)); };
}

/* ---------- reminders (native build only) ---------- */
async function syncReminders() {
  if (!native || !S) return;
  const items = [], now = new Date(), L0 = logicalDate(now, S.end);
  if (!S.finished) for (let k = 0; k < 3; k++) {
    const L = add(L0, k), n = dayNumber(S.start, S.end, add(now, k));
    if (n < 1 || n > DAYS) continue;
    const r = k === 0 ? S.days[S.day] : null, dayDone = k === 0 && isDone(S.day);
    S.tasks.forEach((t, i) => {
      const hm = S.rem[t.id]; if (!hm || dayDone || r?.t[t.id]) return;
      const at = reminderAt(L, hm, S.end); if (at <= now) return;
      items.push({ id: 1000 + k * 100 + i, at, title: `Day ${n}: ${t.n}`, body: 'Get it done, then check it off.' });
    });
    const last = new Date(dayEnd(L, S.end) - 3600e3);
    if (!dayDone && last > now) {
      const left = k === 0 ? S.tasks.length - count(S.day) : 0;
      items.push({ id: 5000 + k, at: last, title: `Day ${n} ends in 1 hour`, body: left ? `${left} left on your list. Finish strong.` : 'Is your list checked off?' });
    }
  }
  try { await notify.replaceAll(items); } catch {}
}

/* ---------- boot ---------- */
(async () => {
  await load();
  if (!native && navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  screen = route();
  if (S) { preStart = dayNumber(S.start, S.end) < 1; }
  render();
  tick();
  ready();
  setInterval(tick, 30000);
  onResume(() => { tick(); syncReminders(); });
  syncReminders();
})();

// Debug helper for testing in a desktop browser: forged.shift(1) moves the start back one day.
window.forged = { shift(n = 1) { S.start = ymd(add(parse(S.start), -n)); save(); tick(); render(); }, get state() { return S; } };
