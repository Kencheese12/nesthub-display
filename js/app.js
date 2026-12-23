// =========================================================
// メイン処理
// ・再生状態を定期取得して画面に反映
// ・ボタン操作を Spotify Web API に送る
// 機能を足すときは「ボタン」「シート」のセクションを真似して追加してください。
// =========================================================
import { CONFIG } from './config.js';
import * as auth from './auth.js';
import { Spotify, setTokenProvider } from './api.js';
import { extractColor, applyTheme } from './color.js';
import { createDemo } from './demo.js';

const $ = (id) => document.getElementById(id);
const el = {
  card: $('card'), cardBg: $('cardBg'), ctxName: $('ctxName'),
  deviceName: $('deviceName'), title: $('title'), artist: $('artist'),
  art: $('art'), progress: $('progress'), progressFill: $('progressFill'),
  progressThumb: $('progressThumb'), timeCur: $('timeCur'), timeDur: $('timeDur'),
  timeRem: $('timeRem'),
  playIcon: $('playIcon'), saveIcon: $('saveIcon'), repeatIcon: $('repeatIcon'),
  btnPlay: $('btnPlay'), btnPrev: $('btnPrev'), btnNext: $('btnNext'),
  btnShuffle: $('btnShuffle'), btnSave: $('btnSave'), btnVolume: $('btnVolume'),
  btnRepeat: $('btnRepeat'), btnDevices: $('btnDevices'), btnQueue: $('btnQueue'),
  btnArtQueue: $('btnArtQueue'), btnDevicesP: $('btnDevicesP'),
  btnVolumeP: $('btnVolumeP'), btnBrandP: $('btnBrandP'), btnSettingsP: $('btnSettingsP'),
  btnIdleDevices: $('btnIdleDevices'), btnSettings: $('btnSettings'),
  btnFullscreen: $('btnFullscreen'), idle: $('idle'),
  sheet: $('sheet'), sheetTitle: $('sheetTitle'), sheetBody: $('sheetBody'),
  btnSheetClose: $('btnSheetClose'), clock: $('clock'), toastEl: $('toast'),
  login: $('login'), btnLogin: $('btnLogin'), clientIdRow: $('clientIdRow'),
  clientIdInput: $('clientIdInput'), redirectUri: $('redirectUri'), loginError: $('loginError'),
};

const isDemo = new URLSearchParams(location.search).has('demo');
let sp = Spotify; // デモ時は偽物に差し替え

// ---------- 状態 ----------
const state = {
  pb: null,          // /me/player のレスポンス
  syncedAt: 0,       // pb を受け取った時刻
  trackUri: null,
  saved: false,
  dragging: false,
  dragRatio: 0,
  holdUntil: 0,      // 操作直後はポーリング結果で上書きしない
};
const contextNameCache = new Map();

// ---------- ユーティリティ ----------
const fmt = (ms) => {
  ms = Math.max(0, ms || 0);
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

let toastTimer;
function toast(msg) {
  el.toastEl.textContent = msg;
  el.toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toastEl.classList.remove('show'), 2600);
}

function clientId() {
  return CONFIG.clientId || localStorage.getItem('sp_client_id') || '';
}

function handleError(e) {
  console.error(e);
  if (e.message === 'NOT_LOGGED_IN') return showLogin();
  if (e.status === 404) return toast('アクティブなデバイスがありません');
  if (e.status === 403) return toast('この操作はできません（Premium が必要な場合があります）');
  toast(e.message || 'エラーが発生しました');
}

// =========================================================
// 描画
// =========================================================
function currentProgress() {
  const pb = state.pb;
  if (!pb?.item) return 0;
  let p = pb.progress_ms || 0;
  if (pb.is_playing) p += Date.now() - state.syncedAt;
  return Math.min(p, pb.item.duration_ms || 0);
}

function render() {
  const pb = state.pb;
  const item = pb?.item;

  el.idle.hidden = !!item;
  if (!item) {
    el.deviceName.textContent = pb?.device?.name || 'デバイス';
    return;
  }

  el.title.textContent = item.name || '';
  el.artist.textContent = item.artists?.map((a) => a.name).join(', ') || item.show?.name || '';
  el.playIcon.setAttribute('href', pb.is_playing ? '#i-pause' : '#i-play');
  el.btnShuffle.classList.toggle('active', !!pb.shuffle_state);
  el.btnRepeat.classList.toggle('active', pb.repeat_state !== 'off');
  el.repeatIcon.setAttribute('href', pb.repeat_state === 'track' ? '#i-repeat-one' : '#i-repeat');
  el.deviceName.textContent = pb.device?.name || 'デバイス';
  const noVol = !!(pb.device && pb.device.supports_volume === false);
  el.btnVolume.disabled = noVol;
  el.btnVolumeP.disabled = noVol;
  el.timeDur.textContent = fmt(item.duration_ms);

  // 曲が変わったとき
  if (item.uri !== state.trackUri) {
    state.trackUri = item.uri;
    onTrackChange(pb);
  }
}

async function onTrackChange(pb) {
  const item = pb.item;
  const img = item.album?.images?.[0]?.url || item.images?.[0]?.url || item.show?.images?.[0]?.url || '';
  if (el.art.getAttribute('src') !== img) {
    if (img) el.art.src = img; else el.art.removeAttribute('src');
    el.cardBg.style.backgroundImage = img ? `url("${img}")` : 'none';
    extractColor(img).then(applyTheme);
  }

  // お気に入り状態
  state.saved = false;
  renderSaved();
  sp.isSaved(item.uri).then((v) => {
    if (state.trackUri === item.uri) { state.saved = v; renderSaved(); }
  }).catch(() => {});

  // ヘッダーの「再生中のプレイリスト/アルバム名」
  el.ctxName.textContent = await resolveContextName(pb);
}

function renderSaved() {
  el.saveIcon.setAttribute('href', state.saved ? '#i-saved' : '#i-add');
  el.btnSave.classList.toggle('active', state.saved);
}

async function resolveContextName(pb) {
  const ctx = pb.context;
  const item = pb.item;
  if (!ctx) return item.album?.name || item.show?.name || 'Spotify';
  if (contextNameCache.has(ctx.uri)) return contextNameCache.get(ctx.uri);

  let name = null;
  const id = ctx.uri.split(':').pop();
  try {
    if (ctx.type === 'album') name = item.album?.name;
    else if (ctx.type === 'show') name = item.show?.name;
    else if (ctx.type === 'playlist') name = (await sp.playlist(id))?.name;
    else if (ctx.type === 'artist') name = (await sp.artist(id))?.name;
    else if (ctx.type === 'collection' || ctx.uri.includes(':collection')) name = 'お気に入りの曲';
  } catch { /* 取得できない場合もある */ }
  name = name || item.album?.name || 'Spotify';
  contextNameCache.set(ctx.uri, name);
  return name;
}

// 進捗バーは毎フレーム更新（API は数秒ごとなので補間する）
function tick() {
  const dur = state.pb?.item?.duration_ms || 0;
  const ratio = state.dragging ? state.dragRatio : dur ? currentProgress() / dur : 0;
  const pct = (ratio * 100).toFixed(3) + '%';
  el.progressFill.style.width = pct;
  el.progressThumb.style.left = pct;
  el.timeCur.textContent = fmt(ratio * dur);
  el.timeRem.textContent = '-' + fmt(Math.max(0, dur - ratio * dur));
  requestAnimationFrame(tick);
}

// =========================================================
// ポーリング
// =========================================================
let pollTimer;
async function poll() {
  clearTimeout(pollTimer);
  let wait = CONFIG.pollIntervalMs;
  try {
    const pb = await sp.playback();
    if (Date.now() >= state.holdUntil) {
      state.pb = pb;
      state.syncedAt = Date.now();
      render();
    }
  } catch (e) {
    if (e.status === 429) wait = e.retryAfter * 1000;
    else if (e.message === 'NOT_LOGGED_IN') return showLogin();
    else console.warn(e);
  }
  if (document.hidden) wait = Math.max(wait, 15000);
  pollTimer = setTimeout(poll, wait);
}
const pollSoon = (ms = 600) => { clearTimeout(pollTimer); pollTimer = setTimeout(poll, ms); };

/** 楽観的更新：先に画面を変えてから API を呼ぶ */
async function act(optimistic, call, { repoll = 600 } = {}) {
  if (state.pb && optimistic) {
    state.pb.progress_ms = currentProgress();
    state.syncedAt = Date.now();
    optimistic(state.pb);
    state.holdUntil = Date.now() + 1500;
    render();
  }
  try {
    await call();
  } catch (e) {
    state.holdUntil = 0;
    handleError(e);
  }
  pollSoon(repoll);
}

// =========================================================
// ボタン
// =========================================================
el.btnPlay.onclick = () => {
  const playing = state.pb?.is_playing;
  act((pb) => { pb.is_playing = !playing; }, () => (playing ? sp.pause() : sp.play()));
};
el.btnNext.onclick = () => act(null, () => sp.next(), { repoll: 400 });
el.btnPrev.onclick = () => act(null, () => sp.previous(), { repoll: 400 });

el.btnShuffle.onclick = () => {
  const next = !state.pb?.shuffle_state;
  act((pb) => { pb.shuffle_state = next; }, () => sp.shuffle(next));
};

el.btnRepeat.onclick = () => {
  const order = ['off', 'context', 'track'];
  const next = order[(order.indexOf(state.pb?.repeat_state || 'off') + 1) % 3];
  act((pb) => { pb.repeat_state = next; }, () => sp.repeat(next));
};

el.btnSave.onclick = async () => {
  const uri = state.trackUri;
  if (!uri) return;
  const next = !state.saved;
  state.saved = next;
  renderSaved();
  try {
    await (next ? sp.save(uri) : sp.unsave(uri));
    toast(next ? 'お気に入りに追加しました' : 'お気に入りから削除しました');
  } catch (e) {
    state.saved = !next;
    renderSaved();
    handleError(e);
  }
};

// ---------- シーク（タップ & ドラッグ） ----------
function ratioFromEvent(e) {
  const r = el.progress.getBoundingClientRect();
  return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
}
el.progress.addEventListener('pointerdown', (e) => {
  if (!state.pb?.item) return;
  state.dragging = true;
  state.dragRatio = ratioFromEvent(e);
  el.progress.classList.add('dragging');
  el.progress.setPointerCapture(e.pointerId);
});
el.progress.addEventListener('pointermove', (e) => {
  if (state.dragging) state.dragRatio = ratioFromEvent(e);
});
const endDrag = (e) => {
  if (!state.dragging) return;
  state.dragging = false;
  el.progress.classList.remove('dragging');
  const ms = ratioFromEvent(e) * state.pb.item.duration_ms;
  act((pb) => { pb.progress_ms = ms; }, () => sp.seek(ms));
};
el.progress.addEventListener('pointerup', endDrag);
el.progress.addEventListener('pointercancel', () => { state.dragging = false; el.progress.classList.remove('dragging'); });

// =========================================================
// シート（キュー / デバイス / 音量 / 設定）
// 新しい画面を追加するときは openSheet(タイトル, 描画関数) を使う
// =========================================================
function openSheet(title, build) {
  el.sheetTitle.textContent = title;
  el.sheetBody.innerHTML = '<p class="empty-msg">読み込み中…</p>';
  el.sheet.classList.add('open');
  el.sheet.setAttribute('aria-hidden', 'false');
  Promise.resolve(build(el.sheetBody)).catch((e) => {
    el.sheetBody.innerHTML = '<p class="empty-msg">読み込めませんでした</p>';
    handleError(e);
  });
}
function closeSheet() {
  el.sheet.classList.remove('open');
  el.sheet.setAttribute('aria-hidden', 'true');
}
el.btnSheetClose.onclick = closeSheet;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function trackRow(t, current = false) {
  const img = t.album?.images?.at(-1)?.url || t.images?.at(-1)?.url || '';
  const sub = t.artists?.map((a) => a.name).join(', ') || t.show?.name || '';
  return `<div class="list-item${current ? ' current' : ''}">
    ${img ? `<img src="${esc(img)}" alt="">` : '<div class="ph"><svg><use href="#i-queue"/></svg></div>'}
    <div class="txt"><div class="t1">${esc(t.name)}</div><div class="t2">${esc(sub)}</div></div>
  </div>`;
}

// キュー
function openQueue() {
  openSheet('キュー', async (body) => {
    const q = await sp.queue();
    let html = '';
    if (q?.currently_playing) html += `<div class="section-label">再生中</div>${trackRow(q.currently_playing, true)}`;
    if (q?.queue?.length) html += `<div class="section-label">次に再生</div>${q.queue.slice(0, 30).map((t) => trackRow(t)).join('')}`;
    body.innerHTML = html || '<p class="empty-msg">キューは空です</p>';
  });
}
el.btnQueue.onclick = openQueue;
el.btnArtQueue.onclick = openQueue;

// デバイス
const deviceIcon = { Computer: 'i-devices', Smartphone: 'i-devices', Speaker: 'i-volume' };
function openDevices() {
  openSheet('再生デバイス', async (body) => {
    const { devices = [] } = (await sp.devices()) || {};
    if (!devices.length) {
      body.innerHTML = '<p class="empty-msg">デバイスが見つかりません。スマホやPCで Spotify を開いてください。</p>';
      return;
    }
    body.innerHTML = devices.map((d) => `
      <button class="list-item${d.is_active ? ' current' : ''}" data-id="${esc(d.id)}">
        <div class="ph"><svg><use href="#${deviceIcon[d.type] || 'i-devices'}"/></svg></div>
        <div class="txt"><div class="t1">${esc(d.name)}</div><div class="t2">${esc(d.type)}${d.is_active ? '・再生中' : ''}</div></div>
      </button>`).join('');
    body.querySelectorAll('[data-id]').forEach((b) => {
      b.onclick = async () => {
        try {
          await sp.transfer(b.dataset.id, true);
          toast('デバイスを切り替えました');
          closeSheet();
          pollSoon(800);
        } catch (e) { handleError(e); }
      };
    });
  });
}
el.btnDevices.onclick = openDevices;
el.btnDevicesP.onclick = openDevices;
el.btnBrandP.onclick = openDevices;
el.btnIdleDevices.onclick = openDevices;

// 音量
function openVolume() {
  openSheet('音量', (body) => {
    const v = state.pb?.device?.volume_percent ?? 50;
    body.innerHTML = `
      <div class="volume-box">
        <svg><use href="#i-volume"/></svg>
        <input type="range" min="0" max="100" step="1" value="${v}" id="volRange">
        <output id="volOut">${v}</output>
      </div>
      <p class="empty-msg" style="padding-top:0">${esc(state.pb?.device?.name || '')}</p>`;
    const range = body.querySelector('#volRange');
    const out = body.querySelector('#volOut');
    let timer;
    range.oninput = () => {
      out.textContent = range.value;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (state.pb?.device) state.pb.device.volume_percent = +range.value;
        sp.volume(+range.value).catch(handleError);
      }, 250); // 連打しないよう少し待つ
    };
  });
}
el.btnVolume.onclick = openVolume;
el.btnVolumeP.onclick = openVolume;

// 設定
function openSettings() {
  openSheet('設定', (body) => {
    body.innerHTML = `
      <div class="settings">
        <div>Redirect URI：<code>${esc(auth.getRedirectUri())}</code></div>
        <div>Client ID：<code>${esc(clientId() || '未設定')}</code></div>
        ${isDemo ? '<div>デモモードで表示中</div>' : ''}
        <div class="row">
          <button class="btn" id="setReload">再読み込み</button>
          ${CONFIG.clientId ? '' : '<button class="btn" id="setClient">Client ID を変更</button>'}
          ${isDemo ? '<button class="btn" id="setExitDemo">デモを終了</button>' : '<button class="btn danger" id="setLogout">ログアウト</button>'}
        </div>
      </div>`;
    body.querySelector('#setReload').onclick = () => location.reload();
    const c = body.querySelector('#setClient');
    if (c) c.onclick = () => { localStorage.removeItem('sp_client_id'); auth.logout(); location.reload(); };
    const lo = body.querySelector('#setLogout');
    if (lo) lo.onclick = () => { auth.logout(); location.reload(); };
    const ex = body.querySelector('#setExitDemo');
    if (ex) ex.onclick = () => { location.href = auth.getRedirectUri(); };
  });
}
el.btnSettings.onclick = openSettings;
el.btnSettingsP.onclick = openSettings;

// 全画面
el.btnFullscreen.onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
};

// =========================================================
// 時計・スリープ防止
// =========================================================
function updateClock() {
  el.clock.textContent = new Date().toLocaleTimeString('ja-JP', { hour: 'numeric', minute: '2-digit' });
}
setInterval(updateClock, 10_000);
updateClock();

let wakeLock = null;
async function keepAwake() {
  if (!CONFIG.keepScreenOn || !('wakeLock' in navigator) || document.hidden) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { keepAwake(); pollSoon(100); }
});

// =========================================================
// ログイン画面
// =========================================================
function showLogin(errorMsg = '') {
  clearTimeout(pollTimer);
  el.login.hidden = false;
  el.redirectUri.textContent = auth.getRedirectUri();
  el.clientIdRow.hidden = !!CONFIG.clientId;
  el.clientIdInput.value = localStorage.getItem('sp_client_id') || '';
  el.loginError.textContent = errorMsg;
}
el.btnLogin.onclick = () => {
  const id = CONFIG.clientId || el.clientIdInput.value.trim();
  if (!id) { el.loginError.textContent = 'Client ID を入力してください'; return; }
  if (!CONFIG.clientId) localStorage.setItem('sp_client_id', id);
  auth.login(id);
};

// =========================================================
// 起動
// =========================================================
async function start() {
  requestAnimationFrame(tick);

  if (isDemo) {
    sp = createDemo();
    el.login.hidden = true;
    keepAwake();
    poll();
    return;
  }

  setTokenProvider((force) => auth.getAccessToken(clientId(), force));

  try {
    await auth.handleCallback(clientId());
  } catch (e) {
    return showLogin(e.message);
  }

  if (!clientId() || !auth.isLoggedIn()) return showLogin();

  el.login.hidden = true;
  keepAwake();
  poll();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

start();
