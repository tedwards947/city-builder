// The version players see and saves record. The commit is put in at build time (vite.config.ts).
/** 1.0 was released on 2026-12-25; 1.1 (the events: fair, marathon, Herculean Games) on 2026-12-29; 1.3 (neighborhoods, suburbs, day and night) on 2026-12-31. */
export const VERSION = '1.3.0';
declare const __COMMIT__: string | undefined;
export const VERSION_LABEL = `${VERSION} (${typeof __COMMIT__ === 'string' ? __COMMIT__ : 'dev'})`;
