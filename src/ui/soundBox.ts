// Whether the music box (ui/MusicPanel.ts) is on screen: its × puts it away, Menu › Music and sound brings it back.
// Only the box goes; what plays goes on playing. Remembered on the device, open the first time.
// The body's `music-closed` class hides it and closes up the room kept for it (index.html, --mp-row and --mp-foot).

const KEY = 'hud.musicClosed';

let open = ((): boolean => { try { return localStorage.getItem(KEY) !== '1'; } catch { return true; } })();

export const soundBoxOpen = (): boolean => open;

/** Put the page's class in step with the choice. */
export function applySoundBox(): void { document.body.classList.toggle('music-closed', !open); }

export function setSoundBoxOpen(on: boolean): void {
  open = on;
  try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, '1'); } catch { /* private window: not remembered */ }
  applySoundBox();
}
