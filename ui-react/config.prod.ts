import legacy from '@vitejs/plugin-legacy';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { constants } from 'node:zlib';
import license from 'rollup-plugin-license';
import { visualizer } from 'rollup-plugin-visualizer';
import { BuildOptions, PluginOption, defineConfig, loadEnv } from 'vite';
import { compression, defineAlgorithm } from 'vite-plugin-compression2';
import configBase from './config.base.ts';

/** Catch-all group for app code; `shortenChunkName` strips it off the filenames. */
const APP_GROUP = 'app';

export default defineConfig(({ mode }) => {
  const { PRODUCTION_FOLDER, VITE_LEGACY, PREVIEW_SERVER, ANALYZE, ANALYZE_DIR } = loadEnv(mode, process.cwd(), '');
  const isRelease = VITE_LEGACY === "true";
  const plugins: PluginOption[] = isRelease ? [
    ...configBase.plugins,
    legacy({
      modernTargets: ['Firefox >= 88', 'Chrome >=89', 'Safari >=15', 'Edge >=89'],
      modernPolyfills: true,
    })
  ] : [
    ...configBase.plugins
  ];
  plugins.push(prioritizeStylesheet());
  plugins.push(
    compression({
      include: /\.(js|mjs|css|svg|json|map)$/i,
      exclude: /\.(br|gz)$/i,
      threshold: 1024,
      algorithms: [
        defineAlgorithm('gzip', { level: isRelease ? constants.Z_BEST_COMPRESSION : constants.Z_DEFAULT_COMPRESSION }),
        defineAlgorithm('brotliCompress', {
          params: { [constants.BROTLI_PARAM_QUALITY]: isRelease ? constants.BROTLI_MAX_QUALITY : 5 },
        }),
      ],
      logLevel: 'silent'
    }) as PluginOption
  );

  if (ANALYZE === "true") {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const buildStamp = `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
    const statsFile = path.resolve(import.meta.dirname, ANALYZE_DIR || './build', `bundle-stats-${buildStamp}.html`);
    plugins.push(bundleSizeReporter(25, statsFile));
    plugins.push(precompressReporter(path.resolve(import.meta.dirname, PRODUCTION_FOLDER || 'build', 'assets')));
    plugins.push(
      visualizer({
        filename: statsFile,
        title: `XorMon UI – bundle size (${buildStamp})`,
        template: 'treemap',
        gzipSize: true,
        brotliSize: true,
      }) as PluginOption
    );
  }

  const conditionalBuildOptions: BuildOptions = {};
  if (VITE_LEGACY !== "true") {
    conditionalBuildOptions.target = [ // recommended in Vite v6
      'chrome89',
      'firefox88',
      'safari15',
      'edge89',
    ];
  }
  return {
    ...configBase,
    plugins,
    preview: {
      proxy: {
        '/api': { target: PREVIEW_SERVER, changeOrigin: true, secure: false },
        '/websocket': { target: PREVIEW_SERVER, changeOrigin: true, secure: false, ws: true },
      },
    },
    css: {
      devSourcemap: true,
      preprocessorOptions: {
        less: {
          ...configBase.css?.preprocessorOptions?.less,
          sourceMap: {},
        } as Less.Options,
      }
    },
    build: {
      ...conditionalBuildOptions,
      chunkSizeWarningLimit: 2000,
      reportCompressedSize: false,
      outDir: PRODUCTION_FOLDER,
      //assetsDir: './', // sourceRoot cannot be set in Vite -> mapping error stacktrace to sourcemaps fails
      cssCodeSplit: false,
      sourcemap: true,
      rolldownOptions: {
        output: {
          // Modules run in source order even across chunk import cycles, which the entries-aware merging
          // below can create (a class would extend an undefined base: white page). Costs ~15 % more initial JS.
          strictExecutionOrder: true,
          chunkFileNames: chunk => `assets/${shortenChunkName(chunk.name)}-[hash].js`,
          codeSplitting: {
            groups: [
              { name: 'vendor-plotly', test: /[\\/]node_modules[\\/](plotly\.js|@plotly)[\\/]/, priority: 45 },
              // Graph types and plot helpers read each other at module load; one chunk keeps them out of cross-chunk cycles.
              { name: 'xm-graph', test: /[\\/]src[\\/]component[\\/]graph[\\/]/, priority: 22 },
              { name: 'xm-components', test: /[\\/]src[\\/]component[\\/][^\\/]+[\\/]Xm[A-Z]/, maxModuleSize: 8000, priority: 20 },
              { name: 'vendor-lodash', test: /[\\/]node_modules[\\/]lodash(-es)?[\\/]/, priority: 40 },
              { name: 'vendor-antd-icons', test: /[\\/]node_modules[\\/]@ant-design[\\/]icons/, priority: 35 },
              { name: 'vendor-antd', test: /[\\/]node_modules[\\/](antd|@rc-component|rc-[^\\/]+)[\\/]/, priority: 30 },
              { name: 'vendor-core', test: /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|axios|zustand|dayjs|culori|react-icons)[\\/]/, priority: 25 }, // App-wide libs that are always needed
              // Catch-all for the rest: stops sub-kB chunks, a connection each on
              // HTTP/1.1. entriesAware keeps routes independent.
              {
                name: APP_GROUP,
                test: /[\\/]src[\\/]/,
                entriesAware: true,
                entriesAwareMergeThreshold: 20480,
                priority: 1,
              },
            ],
          },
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
              output: path.resolve(import.meta.dirname, './build/third-party-licenses.txt'),
            },
          }),
        ],
      }
    }
  };
});

/**
 * `app~index~HsTablePart~Aliases~…~gr2q4drt` -> `index~HsTablePart~and6`.
 * Safe to collapse: uniqueness comes from `[hash]`, not the name.
 */
function shortenChunkName(name: string, keep = 2): string {
  const stripped = name.startsWith(`${APP_GROUP}~`) ? name.slice(APP_GROUP.length + 1) : name;
  const entries = stripped.split('~');
  if (entries.length <= keep) return stripped;
  return `${entries.slice(0, keep).join('~')}~${entries.length - keep}`;
}

/**
 * On HTTP/1.1 the render-blocking stylesheet starves behind Vite's ~20
 * modulepreloads: hoist it into <head> first, drop hints under `minPreloadBytes`.
 */
function prioritizeStylesheet(minPreloadBytes = 60_000): PluginOption {
  const STYLESHEET = /^[ \t]*<link rel="stylesheet"[^>]*>\r?\n?/gm;
  const PRELOAD = /^[ \t]*<link rel="modulepreload"[^>]*href="([^"]+)"[^>]*>\r?\n?/gm;

  return {
    name: 'prioritize-stylesheet',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        let out = html.replace(PRELOAD, (tag, href: string) => {
          const chunk = ctx.bundle?.[href.replace(/^\//, '')];
          // Unknown file: keep the hint rather than guess it away.
          if (chunk?.type !== 'chunk') return tag;
          return chunk.code.length >= minPreloadBytes ? tag : '';
        });

        const styles = [...out.matchAll(STYLESHEET)].map(m => m[0]);
        if (styles.length) {
          for (const s of styles) out = out.replace(s, '');
          out = out.replace(/<head[^>]*>[ \t]*\r?\n?/, head => head + styles.join(''));
        }
        return out;
      },
    },
  };
}

// Prints an aggregated "size by library" breakdown at the end of the build.
// The data is collected in `generateBundle`, but printed in `closeBundle` (the
// last build hook) so the table appears after Vite's own chunk-size listing
// instead of interleaved in the middle of it.
function bundleSizeReporter(topN = 25, statsFile?: string): PluginOption {
  let report = '';
  return {
    name: 'bundle-size-reporter',
    generateBundle(_options, bundle) {
      const byLib: Record<string, number> = {};
      let total = 0;
      for (const file of Object.keys(bundle)) {
        const chunk = bundle[file];
        if (chunk.type !== 'chunk')
          continue;

        const modules = chunk.modules ?? {};
        for (const id of Object.keys(modules)) {
          const size = modules[id]?.renderedLength ?? 0;
          const nm = id.match(/node_modules[/\\]((@[^/\\]+[/\\][^/\\]+)|([^/\\]+))/);
          const key = nm ? nm[1].replace(/\\/g, '/') : (/[/\\]src[/\\]/.test(id) ? '(app src)' : 'other');
          byLib[key] = (byLib[key] ?? 0) + size;
          total += size;
        }
      }

      const kb = (n: number) => `${(n / 1024).toFixed(1).padStart(9)} kB`;
      const rows = Object.entries(byLib).sort((a, b) => b[1] - a[1]).slice(0, topN);
      report = [
        '',
        `\x1b[1m📦 Bundle size by library\x1b[0m (rendered; top ${topN} of ${Object.keys(byLib).length}) — total ${kb(total).trim()}`,
        ...rows.map(([lib, size]) => `  ${kb(size)}  ${lib}`),
        '',
      ].join('\n');
    },
    closeBundle() {
      const lines = [];
      if (report) lines.push(report);
      if (statsFile) lines.push(`\x1b[1m🔗 Treemap:\x1b[0m file://${statsFile}\n`);
      // eslint-disable-next-line no-console
      if (lines.length) console.log(lines.join('\n'));
    },
  };
}

function precompressReporter(assetsDir: string): PluginOption {
  return {
    name: 'precompress-reporter',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      let entries: string[];
      try {
        entries = readdirSync(assetsDir);
      } catch {
        return;
      }
      const kb = (n: number) => `${(n / 1024).toFixed(1)} kB`;
      const sizeOf = (f: string) => existsSync(f) ? statSync(f).size : null;
      const cell = (original: number, comp: number | null) =>
        comp === null ? '—' : `${kb(comp)} (${Math.round((comp / original) * 100)}%)`;

      const rows = entries
        .filter(n => !n.endsWith('.gz') && !n.endsWith('.br'))
        .map(name => {
          const original = statSync(path.join(assetsDir, name)).size;
          return {
            name,
            original: kb(original),
            brotli: cell(original, sizeOf(path.join(assetsDir, name + '.br'))),
            gzip: cell(original, sizeOf(path.join(assetsDir, name + '.gz'))),
            raw: original,
            hasComp: existsSync(path.join(assetsDir, name + '.br')) || existsSync(path.join(assetsDir, name + '.gz')),
          };
        })
        .filter(r => r.hasComp)
        .sort((a, b) => b.raw - a.raw);
      if (!rows.length) return;

      const width = (key: 'original' | 'brotli' | 'gzip') => Math.max(key.length, ...rows.map(r => r[key].length));
      const wo = width('original'), wb = width('brotli'), wg = width('gzip');

      process.stdout.write('\n📦 pre-compressed assets\n');
      process.stdout.write(`  ${'original'.padEnd(wo)}  ${'brotli'.padEnd(wb)}  ${'gzip'.padEnd(wg)}  file\n`);
      for (const r of rows)
        process.stdout.write(`  ${r.original.padStart(wo)}  ${r.brotli.padStart(wb)}  ${r.gzip.padStart(wg)}  ${r.name}\n`);
    },
  };
}