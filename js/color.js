// =========================================================
// ジャケット画像から代表色を取り出して、画面の色を変える
// =========================================================

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      default: h = (r - g) / d + 4;
    }
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

/** 画像 URL から { h, s, l } を返す。失敗したら null */
export function extractColor(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const N = 24;
        const c = document.createElement('canvas');
        c.width = c.height = N;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, N, N);
        const d = ctx.getImageData(0, 0, N, N).data;
        let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const R = d[i], G = d[i + 1], B = d[i + 2];
          const max = Math.max(R, G, B), min = Math.min(R, G, B);
          const sat = (max - min) / 255;
          const lum = (max + min) / 510;
          // 彩度が高く、明るすぎ・暗すぎない色を重視
          const wt = 0.05 + sat * Math.max(0, 1 - Math.abs(lum - 0.5) * 1.6);
          r += R * wt; g += G * wt; b += B * wt; w += wt;
        }
        resolve(rgbToHsl(r / w, g / w, b / w));
      } catch {
        resolve(null); // CORS などで読めなかった
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** 抽出した色を CSS 変数に反映 */
export function applyTheme(color) {
  const root = document.documentElement.style;
  if (!color) {
    root.removeProperty('--accent');
    root.removeProperty('--accent-ink');
    root.removeProperty('--card-a');
    root.removeProperty('--card-b');
    return;
  }
  const h = Math.round(color.h);
  const s = clamp(color.s, 15, 65);
  root.setProperty('--accent', `hsl(${h} ${clamp(s, 30, 60)}% 79%)`);
  root.setProperty('--accent-ink', `hsl(${h} 35% 14%)`);
  root.setProperty('--card-a', `hsl(${h} ${s * 0.55}% 30%)`);
  root.setProperty('--card-b', `hsl(${h} ${s * 0.45}% 15%)`);
}
