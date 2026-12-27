// The water's colour by how far it is from land: pale over the shallows, the game's deep blue further out.
import { LAND, RIVER, type WaterMap } from './waterMap';

const SHALLOW = [0x4a, 0x97, 0xac], DEEP_BLUE = [0x1e, 0x4a, 0x6e];
const mix = (f: number): number[] => SHALLOW.map((v, k) => Math.round(v + (DEEP_BLUE[k] - v) * f));
const SEA_COLOURS = [0, 0.14, 0.42, 0.64, 0.82, 0.93, 1].map(mix), RIVER_COLOURS = [0.28, 0.4, 0.6, 0.72, 0.8, 0.8, 0.8].map(mix);

let small: HTMLCanvasElement | null = null;
/** Paints the water under `n`×`n` tiles from (x0, y0) into `ctx`, one soft wash of colour: the land is drawn over it. */
export function paintWaterGround(ctx: CanvasRenderingContext2D, m: WaterMap, W: number, H: number, x0: number, y0: number, n: number, ts: number): void {
  if (typeof document === 'undefined') return;   // tests
  const S = n + 4;
  small ??= document.createElement('canvas');
  small.width = small.height = S;
  const c = small.getContext('2d');
  if (!c) return;
  const img = c.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const tx = Math.max(0, Math.min(W - 1, x0 + x - 2)), ty = Math.max(0, Math.min(H - 1, y0 + y - 2)), i = ty * W + tx;
    let river = m.kind[i] === RIVER;
    if (m.kind[i] === LAND) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = tx + dx, Y = ty + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && m.kind[Y * W + X] === RIVER) river = true; }
    const v = (river ? RIVER_COLOURS : SEA_COLOURS)[Math.min(6, m.depth[i])], q = (y * S + x) * 4;
    img.data[q] = v[0]; img.data[q + 1] = v[1]; img.data[q + 2] = v[2]; img.data[q + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const was = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, -2 * ts, -2 * ts, S * ts, S * ts);
  ctx.imageSmoothingEnabled = was;
}
