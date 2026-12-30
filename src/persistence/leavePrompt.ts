// Ask before the page is closed or refreshed, only while asked to: a tab that another tab has overtaken is not
// saving its city (ui/OtherTabNotice.ts). The listener is on the window only then.

const ask = (e: BeforeUnloadEvent): void => { e.preventDefault(); e.returnValue = ''; };

export function askBeforeLeaving(target: Pick<Window, 'addEventListener' | 'removeEventListener'>, on: boolean): void {
  if (on) target.addEventListener('beforeunload', ask);   // the same function twice is one listener
  else target.removeEventListener('beforeunload', ask);
}
