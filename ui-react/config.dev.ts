import { defineConfig, loadEnv, UserConfig } from 'vite';
import checker from 'vite-plugin-checker';
import eslint from 'vite-plugin-eslint2';
import { parseBool } from '../common/util/util';
import configBase from './config.base';

export default defineConfig(({ mode }) => {

  const { PORT, OPEN_BROWSER } = loadEnv(mode, process.cwd(), '');

  const cfg: UserConfig = {
    ...configBase,
    plugins: [
      ...configBase.plugins,
      eslint({
        include: 'src/**/*.(js|jsx|ts|tsx)',
        cache: false,
      }),
      checker({ typescript: true }),// overlay: {initialIsOpen: 'error'}})
      // commonjs({
      //   filter(id) {
      //     if (id.includes('node_modules/antd/dist/theme')) {
      //       return true;
      //     }
      //   },
      // }),
    ],
    build: {
      commonjsOptions: { transformMixedEsModules: true }
    },
    server: {
      open: OPEN_BROWSER == null ? true : parseBool(OPEN_BROWSER),
      port: parseInt(PORT),
      strictPort: true,
      host: "0.0.0.0",
    },
  };

  return cfg;
});
