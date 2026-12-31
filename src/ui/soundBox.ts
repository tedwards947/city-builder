// Whether the music box (ui/MusicPanel.ts) is on screen: its × puts it away, Menu › Music and sound brings it back.
// Only the box goes; what plays goes on playing. What the player chose is remembered on the
// device; until then it is open on a computer and closed on a phone or tablet (owner, 2026-12-31).
// The body's `music-closed` class hides it and closes up the room kept for it (index.html, --mp-row and --mp-foot).

const KEY = 'hud.musicClosed';

/** A phone or tablet, as the rest of the HUD tells it (ui/hudCollapse.ts); a narrow window on a computer is not one. */
const touch = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

let open = ((): boolean => {
  let chosen: string | null = null;
  try { chosen = localStorage.getItem(KEY); } catch { /* storage unavailable: as the first time */ }
  return chosen === null ? !touch() : chosen !== '1';
})();

export const soundBoxOpen = (): boolean => open;

/** Put the page's class in step with the choice. */
export function applySoundBox(): void { document.body.classList.toggle('music-closed', !open); }

export function setSoundBoxOpen(on: boolean): void {
  open = on;
  try { localStorage.setItem(KEY, on ? '0' : '1'); } catch { /* private window: not remembered */ }
  applySoundBox();
}
