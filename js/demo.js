// =========================================================
// デモモード（?demo を URL に付けると、ログインなしで見た目を確認できる）
// Spotify オブジェクトと同じ形の偽物を返す
// =========================================================

function makeArt(c1, c2, c3) {
  const c = document.createElement('canvas');
  c.width = c.height = 300;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 300);
  g.addColorStop(0, c1); g.addColorStop(0.6, c2); g.addColorStop(1, c3);
  x.fillStyle = g; x.fillRect(0, 0, 300, 300);
  x.fillStyle = 'rgba(40,25,15,.85)';
  x.beginPath(); x.moveTo(60, 300); x.lineTo(170, 150); x.lineTo(200, 175); x.lineTo(300, 300); x.fill();
  x.fillStyle = 'rgba(255,240,200,.9)';
  x.beginPath(); x.arc(230, 80, 28, 0, Math.PI * 2); x.fill();
  return c.toDataURL('image/png');
}

export function createDemo() {
  const tracks = [
    { name: 'The Plastic Guru (feat. Johnny Marr and Anoushka Shankar)', artists: ['Gorillaz', 'Johnny Marr', 'Anoushka Shankar'], album: 'The Mountain', dur: 195000, colors: ['#6aa7c9', '#e3b26b', '#7a4a2a'] },
    { name: 'Blue Hour Drive', artists: ['Demo Artist'], album: 'Night Roads', dur: 228000, colors: ['#1d2b64', '#4b6cb7', '#0b0f2a'] },
    { name: '夏の終わりのプレイリスト', artists: ['サンプル', 'テスト'], album: 'Summer EP', dur: 201000, colors: ['#ff9a8b', '#ff6a88', '#5b2245'] },
  ].map((t, i) => ({
    id: 'demo' + i,
    uri: 'spotify:track:demo' + i,
    name: t.name,
    duration_ms: t.dur,
    artists: t.artists.map((name) => ({ name })),
    album: { name: t.album, images: [{ url: makeArt(...t.colors) }] },
  }));

  let idx = 0;
  const pb = {
    is_playing: true,
    progress_ms: 8000,
    shuffle_state: false,
    repeat_state: 'off',
    device: { id: 'd1', name: 'リビングのスピーカー', type: 'Speaker', volume_percent: 60, supports_volume: true },
    context: { type: 'album', uri: 'spotify:album:demo' },
    item: tracks[0],
  };
  let base = Date.now();
  const saved = new Set();

  const tick = () => {
    if (pb.is_playing) pb.progress_ms += Date.now() - base;
    base = Date.now();
    if (pb.progress_ms >= pb.item.duration_ms) go(1);
  };
  const go = (d) => {
    idx = (idx + d + tracks.length) % tracks.length;
    pb.item = tracks[idx];
    pb.progress_ms = 0;
  };
  const devices = [
    { id: 'd1', name: 'リビングのスピーカー', type: 'Speaker', is_active: true, volume_percent: 60 },
    { id: 'd2', name: 'iPhone', type: 'Smartphone', is_active: false, volume_percent: 100 },
    { id: 'd3', name: 'MacBook', type: 'Computer', is_active: false, volume_percent: 80 },
  ];

  return {
    playback: async () => { tick(); return structuredClone(pb); },
    play: async () => { tick(); pb.is_playing = true; },
    pause: async () => { tick(); pb.is_playing = false; },
    next: async () => { tick(); go(1); },
    previous: async () => { tick(); pb.progress_ms > 3000 ? (pb.progress_ms = 0) : go(-1); },
    seek: async (ms) => { tick(); pb.progress_ms = ms; },
    shuffle: async (on) => { pb.shuffle_state = on; },
    repeat: async (m) => { pb.repeat_state = m; },
    volume: async (v) => { pb.device.volume_percent = v; },
    devices: async () => ({ devices: devices.map((d) => ({ ...d, is_active: d.id === pb.device.id })) }),
    transfer: async (id) => { const d = devices.find((x) => x.id === id); pb.device = { ...d, supports_volume: true }; },
    queue: async () => ({ currently_playing: pb.item, queue: [1, 2, 0, 1, 2].map((o) => tracks[(idx + o) % tracks.length]) }),
    isSaved: async (uri) => saved.has(uri),
    save: async (uri) => { saved.add(uri); },
    unsave: async (uri) => { saved.delete(uri); },
    playlist: async () => ({ name: 'Demo Playlist' }),
    artist: async () => ({ name: 'Demo Artist' }),
  };
}
