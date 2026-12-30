// ?debug=true: set the time of day and hold it there (render/daylight.ts).

import { CYCLE_SECONDS, DAY_SECONDS, DUSK_SECONDS, daylightHeld, daylightTime, holdDaylight } from '../render/daylight';
import { debugDock, panelFold } from './debugDock';

const TIMES: [string, number][] = [
  ['Morning', 0], ['Sunset', DAY_SECONDS - DUSK_SECONDS / 2], ['Night', DAY_SECONDS + 30], ['Sunrise', CYCLE_SECONDS - DUSK_SECONDS / 2],
];

/** `redraw`: the held time changed, so the map has something new to show. */
export function mountDaylightDebug(redraw: () => void): void {
  const panel = document.createElement('div');
  panel.style.cssText = 'background:rgba(0,0,0,0.85);border-radius:8px;padding:8px 10px;font:11px system-ui,sans-serif;color:#ddd;pointer-events:auto;';
  const title = document.createElement('div');
  title.style.cssText = 'font-weight:bold;color:#9ad';
  const body = document.createElement('div');
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.id = 'daylight-time';
  slider.max = String(CYCLE_SECONDS);
  slider.step = '1';
  slider.style.width = '100%';
  const readout = document.createElement('div');
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;margin-top:4px';
  const show = (): void => {
    const s = Math.floor(daylightTime());
    slider.value = String(s);
    readout.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} of ${CYCLE_SECONDS / 60} min, ${daylightHeld() ? 'held' : 'running'}`;
  };
  const set = (s: number | null): void => { holdDaylight(s); show(); redraw(); };
  slider.addEventListener('input', () => set(Number(slider.value)));
  for (const [name, at] of [...TIMES, ['Run', null] as const]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.addEventListener('click', () => set(at));
    buttons.append(b);
  }
  body.append(slider, readout, buttons);
  panel.append(title, body);
  debugDock().append(panel);
  panelFold(title, 'Day and night (debug)', 'daylight', [body], false);
  show();
  setInterval(show, 1000);
}
