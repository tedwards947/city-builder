// What a player can send us about a crash. Nothing here leaves the browser by itself: the player copies it.
import { VERSION_LABEL } from '../version';

/** Where to report it (public, needs a GitHub account). Nothing of the report goes into the address. */
export const ISSUES_URL = 'https://github.com/tedwards947/city-builder/issues/new';

/** Take folders and web addresses out of a message or stack, leaving file names: no local paths in a report. */
export function scrubPaths(text: string): string {
  return text
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s()]*\//gi, '')
    .replace(/(?:[a-z]:)?(?:[\\/][^\\/\s():'"]+)+[\\/]/gi, '');
}

export interface ReportEnv { userAgent: string; screen: string; map: string; language: string }

export function crashDetails(err: unknown, env: ReportEnv): string {
  const e = err instanceof Error ? err : new Error(String(err));
  const head = `${e.name}: ${e.message}`;
  // Chrome's stack starts with the message again; Firefox's and Safari's do not.
  const stack = (e.stack ?? '').split('\n').filter((l) => l && !head.includes(l.trim())).slice(0, 30).join('\n');
  return [
    `Concretta ${VERSION_LABEL}`,
    scrubPaths(head),
    scrubPaths(stack),
    `Browser: ${env.userAgent}`,
    `Screen: ${env.screen}`,
    `Map: ${env.map}`,
    `Language: ${env.language}`,
  ].filter(Boolean).join('\n');
}

/** An error that is not the game's own to report: a browser extension, a refused sound, a cancelled load. */
export function notOurs(err: unknown, message = '', file = ''): boolean {
  const name = err instanceof Error ? err.name : '';
  return name === 'AbortError' || name === 'NotAllowedError'
    || /^Script error\.?$|ResizeObserver loop/.test(message)
    || /-extension:\/\//.test(file + (err instanceof Error ? err.stack ?? '' : ''));
}
