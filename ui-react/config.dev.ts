import { execSync } from 'node:child_process';
import { defineConfig, loadEnv, UserConfig } from 'vite';
import checker from 'vite-plugin-checker';
import configBase from './config.base.ts';

export default defineConfig(({ mode }) => {

  const { PORT, OPEN_BROWSER, LINT_DEBUG, DEV_ESLINT, BACKEND_SELF_SSL, BROWSER_ISOLATED, DEV_BROWSER, VITE_SERVER } = loadEnv(mode, process.cwd(), '');

  const open = OPEN_BROWSER == null ? true : parseBool(OPEN_BROWSER);

  // The ESLint checker worker holds a full type-aware program of src (several GB); DEV_ESLINT=false drops it.
  const devEslint = DEV_ESLINT == null ? true : parseBool(DEV_ESLINT);

  // Accept the backend's self-signed cert via the dev proxy, not in the browser.
  const useProxy = parseBool(BACKEND_SELF_SSL) && !!VITE_SERVER;

  // Open a dedicated isolated Chrome (own --user-data-dir, per branch).
  if (open && parseBool(BROWSER_ISOLATED)) {
    const devBrowser: DevBrowser = DEV_BROWSER in BROWSER_ARGS ? DEV_BROWSER as DevBrowser : DEFAULT_BROWSER;
    process.env.BROWSER ??= devBrowser;
    process.env.BROWSER_ARGS ??= BROWSER_ARGS[process.env.BROWSER as DevBrowser] ?? BROWSER_ARGS[DEFAULT_BROWSER];
  }

  const cfg: UserConfig = {
    ...configBase,
    define: {
      ...configBase.define,
      __DEV_PROXY__: JSON.stringify(useProxy),
    },
    plugins: [
      ...configBase.plugins,
      checker({
        overlay: {
          initialIsOpen: 'error',
        },
        typescript: true,
        eslint: devEslint && {
          lintCommand: 'eslint "src/**/*.{js,jsx,ts,tsx}"',
          useFlatConfig: true,
          dev: {
            logLevel: LINT_DEBUG === 'error' ? ['error'] : ['error', 'warning']
          }
        },
      }),
    ],
    server: {
      open,
      port: parseInt(PORT),
      strictPort: true,
      host: "0.0.0.0",
      proxy: useProxy ? {
        '/api': { target: VITE_SERVER, changeOrigin: true, secure: false },
        '/socket.io': { target: VITE_SERVER, changeOrigin: true, secure: false, ws: true },
      } : undefined,
    },
  };

  return cfg;
});

const parseBool = (value: string | boolean) => typeof value === 'boolean' ? value : value === 'true';
type DevBrowser = 'google-chrome' | 'chromium' | 'brave-browser' | 'microsoft-edge';

const branchName = (() => {
  try {
    return execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim().replace(/[^\w.-]+/g, '-') || 'detached';
  } catch {
    return 'default';
  }
})();

// --user-data-dir => isolated per-branch profile (own window/login, allows concurrent branches).
// --no-first-run --no-default-browser-check => suppress the "Welcome to Chrome" first-run dialog that shows up because --user-data-dir points at a throwaway, empty profile.
const CHROMIUM_ARGS = `--user-data-dir=/tmp/vite-dev-${branchName} --no-first-run --no-default-browser-check`;

const BROWSER_ARGS: Record<DevBrowser, string> = {
  'google-chrome': CHROMIUM_ARGS,
  'chromium': CHROMIUM_ARGS,
  'brave-browser': CHROMIUM_ARGS,
  'microsoft-edge': CHROMIUM_ARGS,
};

const DEFAULT_BROWSER: DevBrowser = 'google-chrome';
