// What a tool is and its rules, for a finger, which cannot hover for the toolbar's tooltip: picking a tool from the
// toolbar on a touch screen shows its name, price and description as a notice (bottom left, in the notices' style).
// Once per tool per visit. It goes on the first tap on the map, on a tap on itself, with another tool, or in time.

/** How long it stays: long enough to read, and no longer. */
export const toolHintMs = (text: string): number => Math.min(14000, 5000 + text.length * 40);

export class ToolHint<K> {
  private readonly seen = new Set<K>();
  private el: HTMLElement | null = null;
  private tool: K | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly host: () => HTMLElement | null;

  constructor(host: () => HTMLElement | null) { this.host = host; }

  show(tool: K, title: string, text: string): void {
    this.hide();
    const host = this.host();
    if (!host || this.seen.has(tool)) return;
    this.seen.add(tool);
    const el = document.createElement('div');
    el.className = 'toast info toast-full tool-hint';
    const head = el.appendChild(document.createElement('div'));
    head.className = 'toast-title';
    head.textContent = title;
    el.appendChild(document.createElement('div')).textContent = text;
    el.addEventListener('click', () => this.hide());
    host.appendChild(el);
    this.el = el;
    this.tool = tool;
    this.timer = setTimeout(() => this.hide(), toolHintMs(text));
  }

  /** The tool in hand changed: a hint about another one is out of date. */
  toolIs(tool: K): void { if (tool !== this.tool) this.hide(); }

  hide(): void {
    clearTimeout(this.timer);
    this.el?.remove();
    this.el = null;
    this.tool = null;
  }
}
