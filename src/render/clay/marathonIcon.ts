// The marathon's icon for the heading of its pin (fairPin.ts), beside the fair's tent: a running shoe.

/** A little running shoe, toe to the right, centred on (x, y); `fs` is the heading's letter size, as for the fair's tent. */
export function runningShoe(ctx: CanvasRenderingContext2D, x: number, y: number, fs: number): void {
  const X = (a: number): number => x + a * fs, Y = (b: number): number => y + b * fs;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // The upper: heel tab, the dip at the ankle, the tongue, and down over the laces to the toe.
  ctx.fillStyle = '#c4552d';
  ctx.beginPath();
  ctx.moveTo(X(-0.6), Y(0.26)); ctx.lineTo(X(-0.62), Y(-0.4));
  ctx.quadraticCurveTo(X(-0.36), Y(-0.14), X(-0.12), Y(-0.44));
  ctx.lineTo(X(0.2), Y(-0.08));
  ctx.quadraticCurveTo(X(0.64), Y(-0.02), X(0.66), Y(0.26));
  ctx.closePath(); ctx.fill();
  // Two laces, and the sole.
  ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = fs * 0.09;
  ctx.beginPath();
  for (const a of [0, 0.16]) { ctx.moveTo(X(a - 0.02), Y(a * 1.1 - 0.26)); ctx.lineTo(X(a - 0.16), Y(a * 1.1 - 0.1)); }
  ctx.stroke();
  ctx.fillStyle = '#24211d';
  ctx.beginPath(); ctx.roundRect(X(-0.66), Y(0.24), fs * 1.36, fs * 0.2, fs * 0.09); ctx.fill();
  ctx.restore();
}
