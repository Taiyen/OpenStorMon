// keeps jest's alias list and tsconfig's in sync; a drift fails a spec with a confusing "module not found" instead of naming the mismatch
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';

type AliasMap = Map<string, string>;

const PROJECT_ROOT = path.resolve(__dirname, '..');

export function aliasesFromTsconfig(paths: Record<string, string[]>, baseDir: string): AliasMap {
  const out: AliasMap = new Map();
  for (const [pattern, targets] of Object.entries(paths)) {
    if (!pattern.endsWith('/*') || targets.length !== 1 || !targets[0].endsWith('*')) {
      throw new Error(`tsconfig alias ${pattern} has a shape this check does not read`);
    }
    const dir = targets[0].slice(0, -1);
    out.set(pattern.slice(0, -2), path.resolve(baseDir, dir));
  }
  return out;
}

// only "^@name/(.*)$" mapper entries are aliases (a stylesheet stub, say, is left alone); one that can't map the rest of the path is refused rather than guessed
export function aliasesFromJest(mapper: Record<string, string>, rootDir: string): AliasMap {
  const out: AliasMap = new Map();
  const prefix = '^@';
  const suffix = '/(.*)$';
  for (const [pattern, target] of Object.entries(mapper)) {
    if (!pattern.startsWith(prefix) || !pattern.endsWith(suffix)) {
      continue;
    }
    const alias = pattern.slice(1, -suffix.length);
    if (alias.includes('/') || !target.endsWith('/$1')) {
      throw new Error(`jest alias ${pattern} -> ${target} does not map the rest of the path`);
    }
    const dir = target.slice(0, -'/$1'.length).split('<rootDir>').join(rootDir);
    out.set(alias, path.resolve(dir));
  }
  return out;
}

/** Every way the two alias lists disagree, one readable line each; empty when they match. */
export function aliasDrift(compiler: AliasMap, jestMap: AliasMap, dirExists: (dir: string) => boolean): string[] {
  const problems: string[] = [];
  for (const [alias, dir] of compiler) {
    const jestDir = jestMap.get(alias);
    if (jestDir === undefined) {
      problems.push(`${alias}: known to the compiler, missing in jest (compiler dir ${dir})`);
    } else if (jestDir !== dir) {
      problems.push(`${alias}: jest points at ${jestDir}, compiler at ${dir}`);
    }
    if (!dirExists(dir)) {
      problems.push(`${alias}: directory ${dir} does not exist`);
    }
  }
  for (const [alias, dir] of jestMap) {
    if (!compiler.has(alias)) {
      problems.push(`${alias}: known to jest (${dir}), unknown to the compiler`);
    }
  }
  return problems;
}

function readLiveConfig(): { compiler: AliasMap; jestMap: AliasMap } {
  const tsconfigPath = path.join(PROJECT_ROOT, 'tsconfig.json');
  const parsed = ts.readConfigFile(tsconfigPath, ts.sys.readFile);
  if (parsed.error) {
    throw new Error(ts.flattenDiagnosticMessageText(parsed.error.messageText, '\n'));
  }
  const options = parsed.config.compilerOptions;
  const compiler = aliasesFromTsconfig(options.paths, path.resolve(PROJECT_ROOT, options.baseUrl));

  const pkg = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8'));
  const jestMap = aliasesFromJest(pkg.jest.moduleNameMapper, PROJECT_ROOT);
  return { compiler, jestMap };
}

const isDir = (dir: string) => fs.existsSync(dir) && fs.statSync(dir).isDirectory();

describe('jest import aliases follow tsconfig', () => {
  it('the live package.json and tsconfig.json agree on every alias', () => {
    const { compiler, jestMap } = readLiveConfig();
    expect(compiler.size).toBeGreaterThan(0);
    expect(aliasDrift(compiler, jestMap, isDir)).toEqual([]);
  });

  it('a jest alias resolving one level above the project is reported', () => {
    // "<rootDir>/../src" was fine while rootDir was src/, but silently escaped the project once rootDir became the package root
    const compiler = aliasesFromTsconfig({ '@xormon/*': ['*'] }, '/project/src');
    const jestMap = aliasesFromJest({ '^@xormon/(.*)$': '<rootDir>/../src/$1' }, '/project');
    expect(aliasDrift(compiler, jestMap, () => true)).toEqual([
      '@xormon: jest points at /src, compiler at /project/src',
    ]);
  });

  it('an alias only the compiler knows is reported', () => {
    const compiler = aliasesFromTsconfig({ '@entity/*': ['entity/*'], '@dto/*': ['common/*'] }, '/project/src');
    const jestMap = aliasesFromJest({ '^@dto/(.*)$': '<rootDir>/src/common/$1' }, '/project');
    expect(aliasDrift(compiler, jestMap, () => true)).toEqual([
      '@entity: known to the compiler, missing in jest (compiler dir /project/src/entity)',
    ]);
  });

  it('an alias only jest knows is reported', () => {
    const compiler = aliasesFromTsconfig({ '@dto/*': ['common/*'] }, '/project/src');
    const jestMap = aliasesFromJest(
      { '^@dto/(.*)$': '<rootDir>/src/common/$1', '^@extra/(.*)$': '<rootDir>/src/extra/$1' },
      '/project',
    );
    expect(aliasDrift(compiler, jestMap, () => true)).toEqual([
      '@extra: known to jest (/project/src/extra), unknown to the compiler',
    ]);
  });

  it('an alias whose directory is gone is reported even when both lists agree', () => {
    const compiler = aliasesFromTsconfig({ '@gone/*': ['gone/*'] }, '/project/src');
    const jestMap = aliasesFromJest({ '^@gone/(.*)$': '<rootDir>/src/gone/$1' }, '/project');
    expect(aliasDrift(compiler, jestMap, () => false)).toEqual(['@gone: directory /project/src/gone does not exist']);
  });

  it('matching lists with existing directories report nothing', () => {
    const compiler = aliasesFromTsconfig({ '@const/*': ['common/constants/*'] }, '/project/src');
    const jestMap = aliasesFromJest({ '^@const/(.*)$': '<rootDir>/src/common/constants/$1' }, '/project');
    expect(aliasDrift(compiler, jestMap, () => true)).toEqual([]);
  });

  it('a mapper entry that is not an alias is not counted as one', () => {
    const jestMap = aliasesFromJest({ '\\.css$': 'identity-obj-proxy' }, '/project');
    expect(jestMap.size).toBe(0);
  });

  it('an alias entry that drops the rest of the import path is refused rather than guessed', () => {
    expect(() => aliasesFromJest({ '^@dto/(.*)$': '<rootDir>/src/common/index' }, '/project')).toThrow(
      /does not map the rest of the path/,
    );
  });
});
