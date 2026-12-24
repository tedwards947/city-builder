import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

// The short commit for the version label (src/version.ts). Cloudflare Pages sets CF_PAGES_COMMIT_SHA on its builds.
function commit(): string {
  const sha = process.env.CF_PAGES_COMMIT_SHA;
  if (sha) return sha.slice(0, 7);
  try { return execSync('git rev-parse --short=7 HEAD').toString().trim(); } catch { return 'dev'; }
}

export default defineConfig({ define: { __COMMIT__: JSON.stringify(commit()) } });
