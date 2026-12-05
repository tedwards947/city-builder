// Outside connections (CONNECTIONS_DESIGN.md, sim/connections.ts), as drawn.
//
//   THE STUB    Beyond the map edge at each point, a few tiles of highway or ground
//               track drawn with the same pieces as on the map, on a faint verge,
//               fading into the dark. A point not yet joined shows its stub dimmed.
//   THE SIGN    Beside the first stub tile: a green board with a highway and an arrow
//               pointing out to the region, or a blue one with a train.
//   THE POINT   On the map, the point's own tile. Not yet joined, it has a faint dashed
//               amber outline; while the player holds the highway tool (highway points)
//               or the track tool (rail points) it pulses brighter, as "build here".
//               Once joined, the road or track on it runs on into the stub (chunkPainter
//               adds the off-map side through offMapSide).
//
//   A FREEWAY POINT  (sim/connections.ts; PLACEHOLDER until graphics paints the real mouth.)
//               A raised deck two tiles wide running off the map from the point's two mouth
//               tiles, with the highway sign. LOCKED (the city is too small for it yet): grey
//               and faint, with a grey dashed outline on its two tiles. Open and not joined:
//               the amber outline round both tiles, pulsing while the freeway tool is held.
//               Everything it needs is in connectionStatus(): tiles, locked, joined, unlockAt.
//
// Points change only on a new city or a load, and whether one is joined comes from the
// tile itself, so nothing here needs a cache.

import type { World } from '../../sim/World';
import { connectionOn, connectionLocked, edgeOf, isJoined, type Connection, type ConnectionKind } from '../../sim/connections';
import { ROAD_HIGHWAY, ROAD_NONE } from '../../sim/constants';
import { drawClayRoad } from './roads';
import { drawRailTile } from './rail';
import { FREEWAY_LIFT } from '../freewayArt';

type Ctx = CanvasRenderingContext2D;

/** Tiles of stub beyond the edge; the last ones fade out. */
const STUB_TILES = 4;
/** Outward step per edge (EDGE_N, E, S, W). */
const OUT: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const BG = '#0d1b2a';
const VERGE = 'rgba(116,140,96,0.32)';
const HINT = '#ffc94a', HINT_EDGE = 'rgba(20,16,4,0.85)', HINT_LOCKED = '#b4b8bd';
const SIGN: Record<ConnectionKind, string> = { highway: '#2f7d4a', rail: '#2c5d9e', freeway: '#2f7d4a' };

/**
 * The edge whose off-map side the road or track on tile `i` runs on to: the tile is a
 * point of this kind. -1 otherwise. Cheap for tiles away from the edge.
 */
export function offMapSide(world: World, i: number, kind: ConnectionKind): number {
  const { width, height } = world.grid;
  const edge = edgeOf(width, height, i);
  if (edge < 0) return -1;
  const c = connectionOn(world, i);
  return c && c.kind === kind ? c.edge : -1;
}

/**
 * Every point's stub and sign, off the map. `ox, oy`: screen position of tile (0, 0);
 * `T`: pixels a tile. Drawn after the chunk layer, before the map's edge line.
 */
export function drawConnectionStubs(ctx: Ctx, world: World, ox: number, oy: number, T: number, cw: number, ch: number): void {
  if (world.connections.length === 0) return;
  const { width } = world.grid;
  const span = (STUB_TILES + 2) * T;
  for (const c of world.connections) {
    const tx = c.tile % width, ty = (c.tile - tx) / width;
    const [dx, dy] = OUT[c.edge];
    const ex = ox + (tx + 0.5) * T, ey = oy + (ty + 0.5) * T;   // the point's tile centre
    if (ex < -span || ey < -span || ex > cw + span || ey > ch + span) continue;
    if (c.kind === 'freeway') { drawFreewayMouth(ctx, world, c, ox, oy, T); continue; }
    const joined = isJoined(world, c);
    const along = dx !== 0;   // the stub runs east–west
    ctx.save();
    ctx.globalAlpha = joined ? 1 : 0.55;

    // The verge under the stub: a tile and a half wide.
    const x0 = Math.min(ex + dx * T * 0.5, ex + dx * (STUB_TILES + 0.5) * T), y0 = Math.min(ey + dy * T * 0.5, ey + dy * (STUB_TILES + 0.5) * T);
    ctx.fillStyle = VERGE;
    if (along) ctx.fillRect(x0, ey - T * 0.75, STUB_TILES * T, T * 1.5);
    else ctx.fillRect(ex - T * 0.75, y0, T * 1.5, STUB_TILES * T);

    // The road or track, the same pieces as on the map, joined both ways along the stub.
    for (let k = 1; k <= STUB_TILES; k++) {
      const px = Math.floor(ox + (tx + dx * k) * T), py = Math.floor(oy + (ty + dy * k) * T), Ti = Math.ceil(T);
      if (c.kind === 'highway') {
        // A highway specifically: the stub's art.
        const H = ROAD_HIGHWAY, N = ROAD_NONE;
        drawClayRoad(ctx, H, along ? [N, H, N, H] : [H, N, H, N], false, px, py, Ti);
      } else {
        drawRailTile(ctx, along ? 2 | 8 : 1 | 4, px, py, Ti);
      }
    }

    // Fade out into the dark: clear at the map edge, solid by the stub's end.
    const fx0 = ex + dx * T * 0.5, fy0 = ey + dy * T * 0.5, fx1 = ex + dx * (STUB_TILES + 0.5) * T, fy1 = ey + dy * (STUB_TILES + 0.5) * T;
    const g = ctx.createLinearGradient(fx0, fy0, fx1, fy1);
    g.addColorStop(0, 'rgba(13,27,42,0)'); g.addColorStop(0.35, 'rgba(13,27,42,0.1)'); g.addColorStop(1, BG);
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    // Two pixels past the end too: the road's arms run a pixel past their tile.
    if (along) ctx.fillRect(x0 - 2, ey - T, STUB_TILES * T + 4, T * 2);
    else ctx.fillRect(ex - T, y0 - 2, T * 2, STUB_TILES * T + 4);

    // The sign, beside the first stub tile (right of a north–south stub, above an east–west one).
    if (T >= 7) drawSign(ctx, c.kind, c.edge, ex + dx * T * 1.6 + (along ? 0 : T * 1.05), ey + dy * T * 1.6 + (along ? -T * 1.05 : 0), T, joined);
    ctx.restore();
  }
}

/** Height of the freeway's deck above the ground, in tiles (render/freewayArt.ts: 9 m), and its front face. */
const DECK_LIFT = FREEWAY_LIFT, DECK_FACE = 0.15;

/**
 * A freeway point's mouth, off the map (placeholder art): a raised deck two tiles wide from the mouth's two tiles
 * out to the region, fading into the dark, with the sign. Grey and faint while the point is locked.
 */
function drawFreewayMouth(ctx: Ctx, world: World, c: Connection, ox: number, oy: number, T: number): void {
  const { width } = world.grid;
  const tx = c.tile % width, ty = (c.tile - tx) / width;
  const [dx, dy] = OUT[c.edge];
  const locked = connectionLocked(world, c), joined = isJoined(world, c);
  const along = dx !== 0;   // the deck runs east–west
  const w = along ? STUB_TILES * T : 2 * T, h = along ? 2 * T : STUB_TILES * T;
  const x0 = ox + (dx > 0 ? tx + 1 : dx < 0 ? tx - STUB_TILES : tx) * T;
  const y0 = oy + (dy > 0 ? ty + 1 : dy < 0 ? ty - STUB_TILES : ty) * T;
  const lift = DECK_LIFT * T;
  ctx.save();
  ctx.globalAlpha = locked ? 0.6 : joined ? 1 : 0.8;
  ctx.fillStyle = 'rgba(10,14,20,0.4)';
  ctx.fillRect(x0 + 0.14 * T, y0, w, h);                                   // its shadow on the ground
  ctx.fillStyle = locked ? '#2c2e31' : '#3d4045';
  ctx.fillRect(x0, y0 - lift + h, w, DECK_FACE * T);                       // the front face
  ctx.fillStyle = locked ? '#5f6164' : '#8b8e93';
  ctx.fillRect(x0, y0 - lift, w, h);                                       // the deck
  if (T >= 8) {
    ctx.strokeStyle = locked ? '#8a8c8f' : '#e6e8ea'; ctx.lineWidth = Math.max(2, T * 0.07);
    ctx.beginPath();
    if (along) { ctx.moveTo(x0, y0 - lift); ctx.lineTo(x0 + w, y0 - lift); ctx.moveTo(x0, y0 - lift + h); ctx.lineTo(x0 + w, y0 - lift + h); }
    else { ctx.moveTo(x0, y0 - lift); ctx.lineTo(x0, y0 - lift + h); ctx.moveTo(x0 + w, y0 - lift); ctx.lineTo(x0 + w, y0 - lift + h); }
    ctx.stroke();
    ctx.strokeStyle = locked ? '#8a8c8f' : '#f4d95c'; ctx.lineWidth = Math.max(1, T * 0.06); ctx.setLineDash([T * 0.2, T * 0.2]);
    ctx.beginPath();
    if (along) { ctx.moveTo(x0, y0 - lift + h / 2); ctx.lineTo(x0 + w, y0 - lift + h / 2); }
    else { ctx.moveTo(x0 + w / 2, y0 - lift); ctx.lineTo(x0 + w / 2, y0 - lift + h); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  // Fade out into the dark: clear at the map edge, solid by the deck's end.
  const g = ctx.createLinearGradient(dx > 0 ? x0 : dx < 0 ? x0 + w : 0, dy > 0 ? y0 : dy < 0 ? y0 + h : 0, dx > 0 ? x0 + w : dx < 0 ? x0 : 0, dy > 0 ? y0 + h : dy < 0 ? y0 : 0);
  g.addColorStop(0, 'rgba(13,27,42,0)'); g.addColorStop(0.35, 'rgba(13,27,42,0.1)'); g.addColorStop(1, BG);
  ctx.globalAlpha = 1;
  ctx.fillStyle = g;
  ctx.fillRect(x0 - 2, y0 - lift - 2, w + 4, h + lift + DECK_FACE * T + 4);
  // The sign, beside the deck near the map's edge (right of a north–south deck, above an east–west one).
  if (T >= 7) {
    const sx = along ? ox + (tx + 0.5 + dx * 1.6) * T : x0 + w + T * 0.55, sy = along ? y0 - lift - T * 0.35 : oy + (ty + 0.5 + dy * 1.6) * T;
    ctx.globalAlpha = locked ? 0.5 : 1;
    drawSign(ctx, c.kind, c.edge, sx, sy, T, joined && !locked);
  }
  ctx.restore();
}

/** The board: posts, a panel with a white rim, a highway or a train, and an arrow out to the region. */
function drawSign(ctx: Ctx, kind: ConnectionKind, edge: number, cx: number, cy: number, T: number, joined: boolean): void {
  const w = T * 0.86, h = T * 0.54, top = cy - h * 0.8, left = cx - w / 2;
  ctx.globalAlpha *= joined ? 1 : 0.7;
  // Posts and their shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, top + h + T * 0.22, w * 0.42, T * 0.06, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9aa0a6';
  const pw = Math.max(1, T * 0.04);
  ctx.fillRect(left + w * 0.22 - pw / 2, top + h - 1, pw, T * 0.22);
  ctx.fillRect(left + w * 0.78 - pw / 2, top + h - 1, pw, T * 0.22);
  // Panel.
  const r = Math.max(1, T * 0.06);
  ctx.fillStyle = '#f2f2ee';
  ctx.beginPath(); ctx.roundRect(left, top, w, h, r); ctx.fill();
  const b = Math.max(1, T * 0.035);
  ctx.fillStyle = SIGN[kind];
  ctx.beginPath(); ctx.roundRect(left + b, top + b, w - b * 2, h - b * 2, Math.max(0.5, r - b)); ctx.fill();
  // The picture on the left half.
  const ix = left + w * 0.3, iy = top + h / 2, s = h * 0.32;
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#ffffff';
  if (kind !== 'rail') {
    // Two carriageways narrowing to the horizon (a highway or a freeway point).
    ctx.beginPath();
    ctx.moveTo(ix - s * 1.1, iy + s); ctx.lineTo(ix - s * 0.15, iy - s); ctx.lineTo(ix - s * 0.02, iy - s); ctx.lineTo(ix - s * 0.4, iy + s); ctx.closePath();
    ctx.moveTo(ix + s * 1.1, iy + s); ctx.lineTo(ix + s * 0.15, iy - s); ctx.lineTo(ix + s * 0.02, iy - s); ctx.lineTo(ix + s * 0.4, iy + s); ctx.closePath();
    ctx.fill();
  } else {
    // A train seen from the front: body, window, lamps.
    ctx.beginPath(); ctx.roundRect(ix - s * 0.75, iy - s, s * 1.5, s * 1.75, s * 0.35); ctx.fill();
    ctx.fillStyle = SIGN.rail;
    ctx.fillRect(ix - s * 0.5, iy - s * 0.7, s, s * 0.6);
    ctx.beginPath(); ctx.arc(ix - s * 0.4, iy + s * 0.35, s * 0.14, 0, Math.PI * 2); ctx.arc(ix + s * 0.4, iy + s * 0.35, s * 0.14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ix - s * 0.8, iy + s * 0.9, s * 1.6, Math.max(0.6, s * 0.12));
  }
  // The arrow on the right half, pointing the way the region lies.
  const ax = left + w * 0.72, ay = iy, a = h * 0.3, [ux, uy] = OUT[edge];
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.atan2(uy, ux));
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(a, 0); ctx.lineTo(0, -a * 0.8); ctx.lineTo(0, -a * 0.32); ctx.lineTo(-a, -a * 0.32); ctx.lineTo(-a, a * 0.32); ctx.lineTo(0, a * 0.32); ctx.lineTo(0, a * 0.8); ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * The points not yet joined, outlined on the map. `placing`: the kind whose road or
 * track the player is placing, whose points pulse; null for a faint steady outline.
 */
export function drawConnectionHints(ctx: Ctx, world: World, ox: number, oy: number, T: number, now: number, placing: ConnectionKind | null): void {
  const { width } = world.grid;
  for (const c of world.connections) {
    if (isJoined(world, c)) continue;
    const locked = connectionLocked(world, c);
    const live = placing === c.kind && !locked;
    const tx = c.tile % width, ty = (c.tile - tx) / width;
    const x = ox + tx * T, y = oy + ty * T;
    // A freeway point's outline goes round both tiles of its mouth.
    const two = c.kind === 'freeway', wide = two && (c.edge === 0 || c.edge === 2);
    const W = two && wide ? 2 * T : T, H = two && !wide ? 2 * T : T;
    const pulse = live ? 0.5 + 0.5 * Math.sin(now / 260) : 0;
    const lw = Math.max(1.5, T * (live ? 0.09 : 0.05)), inset = lw / 2 + 0.5;
    ctx.save();
    ctx.globalAlpha = live ? 0.75 + 0.25 * pulse : 0.55;
    if (live) {   // a soft glow under the outline
      ctx.fillStyle = `rgba(255,201,74,${0.12 + 0.18 * pulse})`;
      ctx.fillRect(x, y, W, H);
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = HINT_EDGE; ctx.lineWidth = lw + 2;
    ctx.strokeRect(x + inset, y + inset, W - inset * 2, H - inset * 2);
    ctx.strokeStyle = locked ? HINT_LOCKED : HINT; ctx.lineWidth = lw;
    ctx.setLineDash(live ? [] : [Math.max(2, T * 0.18), Math.max(2, T * 0.12)]);
    ctx.strokeRect(x + inset, y + inset, W - inset * 2, H - inset * 2);
    ctx.restore();
  }
}
