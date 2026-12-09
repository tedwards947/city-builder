// The language switch saves a city in play and waits for the save before it reloads.

import { describe, it, expect } from 'vitest';
import { switchLanguage, type SwitchDeps } from '../ui/LanguagePicker';

function deps(over: Partial<SwitchDeps>, log: string[]): SwitchDeps {
  return { saveCity: null, reload: (u) => { log.push('reload ' + u); }, remember: (l) => { log.push('remember ' + l); }, href: 'https://x.test/play?music=off&lang=ja', retryMs: 1, tries: 5, ...over };
}

describe('switchLanguage', () => {
  it('with no city live it remembers and reloads without ?lang=', async () => {
    const log: string[] = [];
    await switchLanguage('zh', deps({}, log));
    expect(log).toEqual(['remember zh', 'reload https://x.test/play?music=off']);
  });

  it('awaits the save of a live city before it remembers and reloads', async () => {
    const log: string[] = [];
    await switchLanguage('ja', deps({ saveCity: async () => { log.push('save start'); await new Promise((r) => setTimeout(r, 20)); log.push('save done'); return true; } }, log));
    expect(log).toEqual(['save start', 'save done', 'remember ja', 'reload https://x.test/play?music=off']);
  });

  it('tries again while a save is already running, then goes on', async () => {
    const log: string[] = [];
    let n = 0;
    await switchLanguage('en', deps({ saveCity: async () => { n++; log.push('try ' + n); return n === 3; } }, log));
    expect(log).toEqual(['try 1', 'try 2', 'try 3', 'remember en', 'reload https://x.test/play?music=off']);
  });

  it('never hangs on a save that cannot be written: it gives up after its tries and switches', async () => {
    const log: string[] = [];
    await switchLanguage('zh', deps({ saveCity: async () => { throw new Error('disk full'); }, tries: 3 }, log));
    expect(log).toEqual(['remember zh', 'reload https://x.test/play?music=off']);
  });
});
