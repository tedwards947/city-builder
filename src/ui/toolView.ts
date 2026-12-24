// Placing a police station, fire station, school or hospital (or the capstone that stands in for one) opens the
// view of what that service reaches, and leaving the tool closes it again (owner, 2026-12-24). A view the player had
// open before comes back; one they turn on or off themselves meanwhile is theirs, and is left alone.

import type { Tool } from '../input/InputController';
import type { ToolbarOverlay } from './Toolbar';

type View = ToolbarOverlay | 'none';

const TOOL_VIEW: Partial<Record<Tool, ToolbarOverlay>> = {
  police: 'police', policeHq: 'police',
  fire: 'fireCover', fireHq: 'fireCover',
  school: 'school', university: 'school',
  hospital: 'health', generalHospital: 'health',
};

export class ToolView {
  /** The player's view to go back to, while the open one is the tool's; null when the open view is the player's. */
  private before: View | null = null;

  /** Whether the open view was opened by the tool, not the player. */
  get auto(): boolean { return this.before !== null; }

  /** The player picked `tool` with `open` on the map: the view to show now. */
  toolPicked(tool: Tool, open: View): View {
    const view = TOOL_VIEW[tool];
    if (view !== undefined) {
      if (view === open) return open;   // already up, the tool's or the player's own
      this.before ??= open;
      return view;
    }
    const back = this.before ?? open;
    this.before = null;
    return back;
  }

  /** The player turned a view on or off: what shows now is theirs. */
  viewPicked(): void { this.before = null; }
}
