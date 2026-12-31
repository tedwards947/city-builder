// A closed tab's city that has no free slot to go to (persistence/leaveSave.ts): say so, and let the player drop it.

import { t } from '../i18n';

export function askAboutWaiting(waiting: { population: number; discard: () => Promise<void> }): void {
  const root = document.createElement('div');
  root.id = 'waiting-city';
  root.className = 'modal';
  root.innerHTML = `<div class="modal-box" role="alertdialog" style="max-width:420px"><h2></h2><p></p><div class="modal-actions" style="flex-wrap:wrap;gap:8px"></div></div>`;
  root.querySelector('h2')!.textContent = t('ui.otherTab.rescuedTitle');
  root.querySelector('p')!.textContent = t('ui.otherTab.rescueNoRoom', { pop: waiting.population.toLocaleString('en-US') });
  const button = (id: string, label: string, primary: boolean, act: () => void): void => {
    const b = document.createElement('button');
    b.id = id;
    b.className = primary ? 'btn primary' : 'btn';
    b.textContent = label;
    b.addEventListener('click', () => { root.remove(); act(); });
    root.querySelector('.modal-actions')!.appendChild(b);
  };
  button('waiting-city-discard', t('ui.otherTab.rescueDiscard'), false,
    () => { waiting.discard().catch((err) => console.warn('Could not discard the closed tab\'s city:', err)); });
  button('waiting-city-keep', t('ui.otherTab.rescueKeep'), true, () => {});
  document.body.appendChild(root);
}
