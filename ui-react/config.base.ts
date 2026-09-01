import react from '@vitejs/plugin-react';
import path from 'node:path';
import { UserConfig } from "vite";
import svgrPlugin from 'vite-plugin-svgr';
import tsconfigPaths from 'vite-tsconfig-paths';

const configBase: UserConfig = {
  plugins: [
    react({
      babel: {
        parserOpts: {
          plugins: ['decorators-legacy', 'classProperties']
        }
      }
    }),
    tsconfigPaths(),
    svgrPlugin({
      svgrOptions: {
        icon: true,
      },
    }),
    //reactVirtualized(),
  ],
  css: {
    preprocessorOptions: {
      less: {
        javascriptEnabled: true,
      }
    }
  },
  resolve: {
    alias: [
      { find: '@parts', replacement: path.resolve(__dirname, 'src/boxParts') },
      { find: '@const', replacement: path.resolve(__dirname, 'src/common/constants') },
      { find: '@hostcfgs', replacement: path.resolve(__dirname, 'src/common/hostcfgs') },
      { find: '@dto', replacement: path.resolve(__dirname, 'src/common') },
      { find: '@resolve', replacement: path.resolve(__dirname, 'src/resolve') },
      { find: /^~/, replacement: "" }, // ant.design import
      // react-plotly.js imports the dist build while our code imports plotly.js lib
      { find: /^plotly\.js\/dist\/plotly$/, replacement: 'plotly.js/lib/index.js' },
      { find: 'stream', replacement: "stream-browserify" },
      { find: 'process', replacement: "process/browser" },
      { find: 'antd/lib', replacement: 'antd/es' }
    ],
    extensions: ['.cjs', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json'],
    preserveSymlinks: true
  },
};

/** This import 'WRONG_CODE' is causing error.
 * Solution: import is removed before bundling
 * * package: react-virtualized 9.8.0
*/
// react-virtualized no longer used
// const WRONG_CODE = `import { bpfrpt_proptype_WindowScroller } from "../WindowScroller.js";`;
// export function reactVirtualized(): Plugin {
//   return {
//     name: "my-replace:react-virtualized",
//     configResolved() {
//       try {
//         const require = createRequire(import.meta.url)
//         const file = require
//           .resolve("react-virtualized")
//           .replace(
//             path.join('dist', "commonjs", "index.js"),
//             path.join('dist', "es", "WindowScroller", "utils", "onScroll.js"),
//           );
//         const code = fs.readFileSync(file, "utf-8");
//         const modified = code.replace(WRONG_CODE, "");
//         fs.writeFileSync(file, modified);
//       } catch (e) {
//         console.error(e);
//       }
//     },
//   };
// }

export default configBase;