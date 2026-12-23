// =========================================================
// Spotify Web API の薄いラッパー
// 新しい機能を足すときは、ここの api() を使って呼び出すだけでOK。
//   例) await api('GET', '/me/player/recently-played', { query: { limit: 10 } })
// =========================================================

export class ApiError extends Error {
  constructor(status, message, retryAfter = 0) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

let tokenProvider = async () => { throw new Error('NOT_LOGGED_IN'); };

/** (force:boolean) => Promise<string> を登録 */
export function setTokenProvider(fn) {
  tokenProvider = fn;
}

export async function api(method, path, { query, body } = {}) {
  const url = new URL('https://api.spotify.com/v1' + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v);
    }
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await tokenProvider(attempt > 0);
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401 && attempt === 0) continue; // トークン更新して再試行
    if (res.status === 429) {
      throw new ApiError(429, 'リクエストが多すぎます', Number(res.headers.get('Retry-After')) || 2);
    }
    if (res.status === 204) return null;

    const text = await res.text();
    if (!res.ok) {
      let msg = text;
      try { msg = JSON.parse(text).error?.message || text; } catch {}
      throw new ApiError(res.status, msg || `HTTP ${res.status}`);
    }
    if (!text) return null;
    try { return JSON.parse(text); } catch { return null; }
  }
  throw new ApiError(401, '認証に失敗しました');
}

// ---------- よく使う呼び出し ----------
export const Spotify = {
  playback: () => api('GET', '/me/player', { query: { additional_types: 'track,episode' } }),
  play: (deviceId) => api('PUT', '/me/player/play', { query: { device_id: deviceId } }),
  pause: () => api('PUT', '/me/player/pause'),
  next: () => api('POST', '/me/player/next'),
  previous: () => api('POST', '/me/player/previous'),
  seek: (ms) => api('PUT', '/me/player/seek', { query: { position_ms: Math.round(ms) } }),
  shuffle: (on) => api('PUT', '/me/player/shuffle', { query: { state: on } }),
  repeat: (mode) => api('PUT', '/me/player/repeat', { query: { state: mode } }), // off | context | track
  volume: (pct) => api('PUT', '/me/player/volume', { query: { volume_percent: Math.round(pct) } }),
  devices: () => api('GET', '/me/player/devices'),
  transfer: (id, play = true) => api('PUT', '/me/player', { body: { device_ids: [id], play } }),
  queue: () => api('GET', '/me/player/queue'),

  // ライブラリ（2026年の API 変更後の /me/library エンドポイント）
  isSaved: async (uri) => (await api('GET', '/me/library/contains', { query: { uris: uri } }))?.[0] === true,
  save: (uri) => api('PUT', '/me/library', { query: { uris: uri } }),
  unsave: (uri) => api('DELETE', '/me/library', { query: { uris: uri } }),

  playlist: (id) => api('GET', `/playlists/${id}`, { query: { fields: 'name' } }),
  artist: (id) => api('GET', `/artists/${id}`),
};
