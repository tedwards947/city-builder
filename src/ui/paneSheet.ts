// Phone play (owner P0, 2026-12-09: the toolbar and the Budget pane together covered almost the whole phone):
// on a phone-sized touch screen the Budget, Ordinances, Requests and Landmarks panes are sheets (index.html: along the bottom
// in portrait, down the left side in landscape) that fold to their title line. Tap the title to fold or unfold;
// a tap on the map folds an open one instead of closing it, so the city is right there; the × closes it.

const PANES = ['econ-panel', 'ordinance-panel', 'request-log', 'landmark-panel'];
const PHONE = '(max-width: 600px), (max-height: 500px)';

/** The phone-size query, made once (asked every frame: ENG3 saw matchMedia at 1.2% on a throttled phone). */
let phoneQuery: MediaQueryList | null | undefined;
function phoneSized(): boolean {
  if (phoneQuery === undefined) phoneQuery = typeof matchMedia === 'function' ? matchMedia(PHONE) : null;
  return phoneQuery?.matches === true;
}

/** Whether panes show as sheets now: a touch screen of phone size (portrait or landscape). */
export function paneSheets(): boolean {
  return document.body.classList.contains('hud-touch') && phoneSized();
}

export class PaneSheets {
  constructor() {
    // The titles are rebuilt with their panes, so listen once, on the document.
    document.addEventListener('click', (e) => {
      if (!paneSheets()) return;
      const head = (e.target as HTMLElement | null)?.closest?.('.ep-title, .ord-head');
      const pane = head?.parentElement;
      if (!pane || !PANES.includes(pane.id)) return;
      pane.classList.toggle('sheet-collapsed');
    });
  }

  /** Call each frame: marks the body while panes are sheets (titles show a chevron). */
  update(): void {
    const on = paneSheets();
    if (on !== this.shown) { this.shown = on; document.body.classList.toggle('pane-sheets', on); }
  }
  private shown: boolean | null = null;

  /** Unfold every pane (one is being opened). */
  expandAll(): void { for (const id of PANES) document.getElementById(id)?.classList.remove('sheet-collapsed'); }

  /** Fold the open, unfolded pane; false if there is none (or panes are not sheets now). */
  collapseOpen(): boolean {
    if (!paneSheets()) return false;
    for (const id of PANES) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('hidden') && !el.classList.contains('sheet-collapsed')) { el.classList.add('sheet-collapsed'); return true; }
    }
    return false;
  }
}
