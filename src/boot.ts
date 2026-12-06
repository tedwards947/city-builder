import { initLocale } from './i18n';

// Pick and load the language first, so every module's strings come out right.
await initLocale();
await import('./main');
