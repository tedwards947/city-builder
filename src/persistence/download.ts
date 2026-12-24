// Hand the player a save file.
import { saveFileName } from './SaveFile';

export function downloadSave(text: string, cityName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = saveFileName(cityName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
