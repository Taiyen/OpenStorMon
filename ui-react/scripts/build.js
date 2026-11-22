import { spawn } from 'node:child_process';

/**
 * Runs `tsc --noEmit` (typecheck) and `vite build` concurrently.
 *
 * Vite inherits stdio directly, tsc runs quietly in parallel
 * and its output is buffered and printed only at the end — on success it's
 * usually empty, on failure the full type errors are shown.
 *
 * Any CLI args passed to this script are forwarded to `vite build`
 * (e.g. `--config config.prod.ts`, `--sourcemap`). NODE_OPTIONS (heap size) is
 * inherited from the npm script and applies to both child processes.
 *
 * Exit code is non-zero if EITHER process fails; both are always awaited. In
 * particular a failing typecheck fails the whole build even though the bundle
 * also completes.
 */
const viteArgs = process.argv.slice(2);
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

/** Run vite with inherited stdio so its output stays pristine. */
const vite = new Promise((resolve) => {
  const child = spawn(npx, ['vite', 'build', ...viteArgs], { stdio: 'inherit' });
  child.on('close', (code) => resolve(code ?? 1));
  child.on('error', (err) => {
    process.stderr.write(`vite failed to start: ${err.message}\n`);
    resolve(1);
  });
});

/** Run tsc with captured output, printed only after the build finishes. */
const tsc = new Promise((resolve) => {
  const child = spawn(npx, ['tsc', '--noEmit'], { stdio: ['inherit', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (c) => (out += c));
  child.stderr.on('data', (c) => (out += c));
  child.on('close', (code) => resolve({ code: code ?? 1, out }));
  child.on('error', (err) => resolve({ code: 1, out: `tsc failed to start: ${err.message}\n` }));
});

const [viteCode, tscResult] = await Promise.all([vite, tsc]);

const trimmed = tscResult.out.trim();
if (trimmed) {
  process.stdout.write(`\n── typecheck (tsc --noEmit) ──\n${trimmed}\n`);
}
process.stdout.write(
  tscResult.code === 0
    ? '\x1b[32m✓ typecheck passed\x1b[0m\n'
    : `\x1b[31m\n✗ typecheck failed (exit ${tscResult.code})\x1b[0m\n`
);

if (tscResult.code !== 0 || viteCode !== 0) {
  process.stderr.write(`\x1b[31m\nBuild failed (tsc=${tscResult.code}, vite=${viteCode}).\x1b[0m\n`);
  process.exit(1);
}
