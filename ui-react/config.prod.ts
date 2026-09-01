import legacy from '@vitejs/plugin-legacy';
import path from 'node:path';
import license from 'rollup-plugin-license';
import { BuildOptions, PluginOption, defineConfig, loadEnv } from 'vite';
import configBase from './config.base';

export default defineConfig(({ mode }) => {
  const { PRODUCTION_FOLDER, VITE_LEGACY } = loadEnv(mode, process.cwd(), '');
  const plugins: PluginOption[] = VITE_LEGACY === "true" ? [
    ...configBase.plugins,
    legacy({
      // targets: ['defaults', 'not IE <= 11', 'Firefox >= 78', 'Chrome >=87'], // Unnecessary when all custom targets are in the modernTargets option
      modernTargets: ['Firefox >= 78', 'Chrome >=87', 'Safari >=14', 'Edge >=88'],
      //polyfills: ['es/object/has-own'],
      modernPolyfills: true,// ['es/object/has-own'],
    })
  ] : [
    ...configBase.plugins
  ];

  const conditionalBuildOptions: BuildOptions = {};
  if (VITE_LEGACY !== "true") {
    conditionalBuildOptions.target = [ // recommended in Vite v6
      'chrome87',
      'firefox78',
      'safari14.1',
      'edge88',
    ];
  }

  return {
    ...configBase,
    plugins,
    css: {
      devSourcemap: true,
      preprocessorOptions: {
        less: {
          ...configBase.css?.preprocessorOptions?.less,
          sourceMap: {},
        } as Less.Options,
      }
    },
    esbuild: {
      drop: ['debugger'],
      pure: ['console.tag'],
    },
    build: {
      ...conditionalBuildOptions,
      outDir: PRODUCTION_FOLDER,
      //assetsDir: './', // sourceRoot cannot be set in Vite -> mapping error stacktrace to sourcemaps fails
      cssCodeSplit: false,
      sourcemap: true,
      rollupOptions: {
        output: {
          assetFileNames: 'assets/[name].[ext]',
          //experimentalMinChunkSize: 10000,
          sourcemapPathTransform: (relativeSourcePath, sourcemapPath) => {
            // will replace relative paths with absolute paths
            return path.resolve(
              path.dirname(sourcemapPath),
              relativeSourcePath
            );
          },
        },
        plugins: [
          license({
            thirdParty: {
              output: path.resolve(__dirname, './build/third-party-licenses.txt'),
            },
          }),
        ],
      }
    }
  };
});