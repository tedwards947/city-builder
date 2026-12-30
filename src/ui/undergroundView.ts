// When the underground view is on. The player switches it with U or Views > Underground view; picking a subway tool
// also shows it. A view the tool brought goes away with the tool; one the player switched on stays until they switch it
// off. The bulldozer counts as one of the subway tools once the view is on: there it takes out subway track.

import type { Tool } from '../input/InputController';

const SUBWAY_TOOLS: ReadonlySet<Tool> = new Set<Tool>(['railSubway', 'rampSubway', 'subwayStation', 'subwayCross']);

export class UndergroundView {
  on = false;
  /** A subway tool switched it on, not the player. */
  private byTool = false;

  /** The player's switch. */
  toggle(): void {
    this.on = !this.on;
    this.byTool = false;
  }

  toolPicked(tool: Tool): void {
    if (SUBWAY_TOOLS.has(tool)) {
      if (!this.on) { this.on = true; this.byTool = true; }
    } else if (this.byTool && tool !== 'bulldoze') {
      this.on = false;
      this.byTool = false;
    }
  }
}
