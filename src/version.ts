// The version players see and saves record. The commit is put in at build time (vite.config.ts).
/** "-beta" until release day. */
export const VERSION = '1.0.0-beta';
declare const __COMMIT__: string | undefined;
export const VERSION_LABEL = `${VERSION} (${typeof __COMMIT__ === 'string' ? __COMMIT__ : 'dev'})`;
