import babel from '@rolldown/plugin-babel';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import path from 'node:path';
import { UserConfig } from "vite";

const configBase: UserConfig = {
  plugins: [
    react(),
    // Babel 7 only: React Compiler 1.0.0 silently skips components with destructuring
    // defaults under Babel 8, see https://github.com/facebook/react/issues/36868
    babel({
      presets: [reactCompilerPreset()],
      plugins: [['@babel/plugin-syntax-decorators', { legacy: true }]],
    }),
  ],
  css: {
    preprocessorOptions: {
      less: {
        javascriptEnabled: true,
      }
    }
  },
  define: {
    global: 'globalThis', // plotly reads window props through the Node-style `global`
    __DEV_PROXY__: 'false', // dev-only self-signed proxy flag; config.dev.ts overrides it
  },
  resolve: {
    alias: [
      { find: '@parts', replacement: path.resolve(import.meta.dirname, 'src/boxParts') },
      { find: '@const', replacement: path.resolve(import.meta.dirname, 'src/common/constants') },
      { find: '@hostcfgs', replacement: path.resolve(import.meta.dirname, 'src/common/hostcfgs') },
      { find: '@dto', replacement: path.resolve(import.meta.dirname, 'src/common') },
      { find: '@resolve', replacement: path.resolve(import.meta.dirname, 'src/resolve') },
      { find: /^~/, replacement: "" }, // ant.design import

      // plotly partial build: stub unused heavy deps (no map/WebGL/3D traces registered)
      { find: /^maplibre-gl(\/.*)?$/, replacement: path.resolve(import.meta.dirname, 'src/util/maplibre-stub.ts') },
      { find: /^@plotly\/regl(\/.*)?$/, replacement: path.resolve(import.meta.dirname, 'src/util/regl-stub.ts') },
      { find: /^regl(\/.*)?$/, replacement: path.resolve(import.meta.dirname, 'src/util/regl-stub.ts') },
      { find: /plotly\.js\/stackgl_modules/, replacement: path.resolve(import.meta.dirname, 'src/util/stackgl-stub.ts') },
      // plotly partial build

      { find: 'antd/lib', replacement: 'antd/es' }
    ],
    extensions: ['.cjs', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
    dedupe: ['react', 'react-dom'],
    preserveSymlinks: true,
    tsconfigPaths: true,
  },
};

export default configBase;