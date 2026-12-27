// The water's colour by how far it is from land: pale over the shallows, the game's deep blue further out.
import type { WaterMap } from './waterMap';

const SHALLOW = [0x4a, 0x97, 0xac], DEEP_BLUE = [0x1e, 0x4a, 0x6e];
/** Dots painted per tile; the browser's own smoothing does the rest. */
const DOTS = 4;
/** Each dot's share of the four tiles round it, a smooth curve (a cubic B-spline) so no edge of a tile shows. */
const SHARE = Array.from({ length: DOTS }, (_, k) => {
  const p = (k + 0.5) / DOTS + 0.5, f = p % 1, g = 1 - f;
  return { from: p < 1 ? -2 : -1, w: [g * g * g / 6, (3 * f * f * f - 6 * f * f + 4) / 6, (3 * g * g * g - 6 * g * g + 4) / 6, f * f * f / 6] };
});

let small: HTMLCanvasElement | null = null;
/** Paints the water under `n`×`n` tiles from (x0, y0) into `ctx`, one soft wash of colour: the land is drawn over it. */
export function paintWaterGround(ctx: CanvasRenderingContext2D, m: WaterMap, W: number, H: number, x0: number, y0: number, n: number, ts: number): void {
  if (typeof document === 'undefined') return;   // tests
  // One tile of margin, so neighbouring chunks blend alike up to their shared edge; the curve looks two tiles further.
  const S = (n + 2) * DOTS, R = n + 6;
  small ??= document.createElement('canvas');
  small.width = small.height = S;
  const c = small.getContext('2d');
  if (!c) return;
  // Along the rows, then down the columns.
  const across = new Float32Array(R * S);
  for (let y = 0; y < R; y++) {
    const row = Math.max(0, Math.min(H - 1, y0 + y - 3)) * W;
    for (let x = 0; x < S; x++) {
      const { from, w } = SHARE[x % DOTS], tx = x0 - 1 + Math.floor(x / DOTS) + from;
      let v = 0;
      for (let k = 0; k < 4; k++) v += w[k] * m.shade[row + Math.max(0, Math.min(W - 1, tx + k))];
      across[y * S + x] = v;
    }
  }
  const img = c.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    const { from, w } = SHARE[y % DOTS], r = (Math.floor(y / DOTS) + 2 + from) * S;
    for (let x = 0; x < S; x++) {
      const v = w[0] * across[r + x] + w[1] * across[r + S + x] + w[2] * across[r + 2 * S + x] + w[3] * across[r + 3 * S + x], q = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) img.data[q + k] = SHALLOW[k] + (DEEP_BLUE[k] - SHALLOW[k]) * v;
      img.data[q + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  const was = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, -ts, -ts, (n + 2) * ts, (n + 2) * ts);
  ctx.imageSmoothingEnabled = was;
}
