// =========================================================
// Spotify 認証（Authorization Code + PKCE）
// サーバー不要なので GitHub Pages だけで動きます。
// =========================================================

const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
  'user-library-read',
  'user-library-modify',
  'playlist-read-private',
].join(' ');

const TOKEN_KEY = 'sp_tokens';
const VERIFIER_KEY = 'sp_pkce_verifier';
const STATE_KEY = 'sp_auth_state';

/** 今開いているページの URL（index.html は除く）を Redirect URI として使う */
export function getRedirectUri() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}

function randomString(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Base64Url(str) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function saveTokens(json, prev = {}) {
  const t = {
    access_token: json.access_token,
    refresh_token: json.refresh_token || prev.refresh_token,
    expires_at: Date.now() + (json.expires_in || 3600) * 1000,
    scope: json.scope || prev.scope,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(t));
  return t;
}

function loadTokens() {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY)); } catch { return null; }
}

export function isLoggedIn() {
  return !!loadTokens()?.refresh_token;
}

export function logout() {
  localStorage.removeItem(TOKEN_KEY);
}

/** Spotify のログイン画面へ移動 */
export async function login(clientId) {
  const verifier = randomString(48); // 96 文字
  const state = randomString(12);
  localStorage.setItem(VERIFIER_KEY, verifier);
  localStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await sha256Base64Url(verifier),
    scope: SCOPES,
    state,
  });
  location.href = 'https://accounts.spotify.com/authorize?' + params;
}

async function tokenRequest(body) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error_description || json.error || `token error ${res.status}`);
  return json;
}

/**
 * ログイン後に戻ってきたとき (?code=...) の処理。
 * @returns {Promise<boolean>} コールバックを処理したら true
 */
export async function handleCallback(clientId) {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return false;

  const clean = () => history.replaceState(null, '', getRedirectUri());

  if (q.get('error')) {
    clean();
    throw new Error('ログインがキャンセルされました (' + q.get('error') + ')');
  }
  if (q.get('state') !== localStorage.getItem(STATE_KEY)) {
    clean();
    throw new Error('state が一致しません。もう一度ログインしてください');
  }

  const json = await tokenRequest({
    grant_type: 'authorization_code',
    code: q.get('code'),
    redirect_uri: getRedirectUri(),
    client_id: clientId,
    code_verifier: localStorage.getItem(VERIFIER_KEY) || '',
  });
  saveTokens(json);
  localStorage.removeItem(VERIFIER_KEY);
  localStorage.removeItem(STATE_KEY);
  clean();
  return true;
}

let refreshing = null;

/** 有効なアクセストークンを返す（期限切れなら自動更新） */
export async function getAccessToken(clientId, force = false) {
  const t = loadTokens();
  if (!t?.refresh_token) throw new Error('NOT_LOGGED_IN');
  if (!force && Date.now() < t.expires_at - 60_000) return t.access_token;

  // 同時に何度もリフレッシュしないようにまとめる
  if (!refreshing) {
    refreshing = tokenRequest({
      grant_type: 'refresh_token',
      refresh_token: t.refresh_token,
      client_id: clientId,
    })
      .then((json) => saveTokens(json, t).access_token)
      .catch((e) => {
        logout();
        throw new Error('NOT_LOGGED_IN');
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}
