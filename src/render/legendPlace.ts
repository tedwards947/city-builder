/** How far the views' keys (drawn on the canvas, bottom left) stand above their usual place, in CSS pixels: on a phone the music bar and notices are there. Set by main.ts. */
/** `clear` is the room to leave at the right, where a phone's open toolbar stands. */
export const legendPlace = { lift: 0, clear: 0 };

/** `text` in lines no wider than `max` (by `measure`): broken at spaces, or anywhere in text without them (Chinese, Japanese). */
export function wrapText(text: string, max: number, measure: (s: string) => number): string[] {
  const spaced = text.includes(' '), lines: string[] = [];
  let line = '';
  for (const part of spaced ? text.split(' ') : [...text]) {
    const next = line && spaced ? line + ' ' + part : line + part;
    // A full stop or comma does not start a line.
    if (line && measure(next) > max && !/^[。、，：！？）]$/.test(part)) { lines.push(line); line = part; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}
