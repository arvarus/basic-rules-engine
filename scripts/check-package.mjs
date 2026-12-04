/*
 * Smoke test of the published package: packs it, installs the tarball in a throwaway project and
 * uses it the way a consumer would (`import Engine from '@arvarus/barn-benveg'`).
 *
 * It catches what unit tests cannot: a wrong `exports` / `types` entry, a missing file in `files`,
 * test files leaking into the tarball, or a build that does not load as ESM.
 *
 * Usage: npm run test:package (`prepack` compiles the package first).
 */
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

// What the consumer runs. Kept in a file of the temporary project, not in this repository.
const consumer = `
import assert from 'node:assert/strict';
import Engine from '${manifest.name}';

const rules = [
  {
    name: 'Set greeting',
    evaluate: async (context, result) => result.greeting === undefined,
    action: async (context) => ({ greeting: 'hello ' + context.name }),
  },
];
const result = await new Engine({ name: 'world' }, rules).run();
assert.deepEqual(result, { greeting: 'hello world' });
console.log('The packed package works:', result);
`;

// Runs npm through the shell, which resolves `npm.cmd` on Windows. Arguments are quoted (paths).
function npm(args, cwd) {
  const command = ['npm', ...args.map((arg) => JSON.stringify(arg))].join(' ');
  return execSync(command, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

const workDir = mkdtempSync(join(tmpdir(), 'check-package-'));
try {
  // 1. Pack into a temporary directory (the working tree stays clean).
  const packDir = join(workDir, 'pack');
  mkdirSync(packDir);
  const [pack] = JSON.parse(npm(['pack', '--json', '--pack-destination', packDir], root));
  const tarball = join(packDir, pack.filename);
  const packed = new Set(pack.files.map((file) => file.path.replaceAll('\\', '/')));

  // 2. The entry points declared in package.json must be in the tarball, the tests must not.
  const entries = [
    manifest.main,
    manifest.types,
    manifest.exports['.'].types,
    manifest.exports['.'].default,
  ];
  for (const entry of entries) {
    check(
      packed.has(entry.replace(/^\.\//, '')),
      `${entry} is declared in package.json but missing from the tarball`,
    );
  }
  const leaked = [...packed].filter((path) => /\.(test|spec)\.|tsbuildinfo/.test(path));
  check(leaked.length === 0, `files that should not be published: ${leaked.join(', ')}`);

  // 3. Install the tarball in a temporary project and run the consumer code, as ESM.
  const projectDir = join(workDir, 'project');
  mkdirSync(projectDir);
  writeFileSync(
    join(projectDir, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );
  writeFileSync(join(projectDir, 'consumer.mjs'), consumer);
  npm(['install', tarball, '--no-audit', '--no-fund', '--loglevel=error'], projectDir);

  const installedTypes = join(projectDir, 'node_modules', manifest.name, manifest.types);
  check(existsSync(installedTypes), `${manifest.types} is missing from the installed package`);
  process.stdout.write(
    execFileSync(process.execPath, [join(projectDir, 'consumer.mjs')], {
      cwd: projectDir,
      encoding: 'utf8',
    }),
  );
} finally {
  rmSync(workDir, { recursive: true, force: true });
}
