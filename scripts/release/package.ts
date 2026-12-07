/**
 * Builds the `trayful` npm package in `packages/cli/dist`: the CLI, the server's
 * public API for extensions (`trayful/server`) and owner mode (`trayful/owner`), bundled
 * together with core and formats so all share one copy of the server code; a launcher
 * that checks the Node version; the engine client (`trayful/engine`); type declarations
 * for each; and the resources
 * the server reads at run time (see packages/server/src/shipped/resources.ts).
 * Run it through `pnpm package`, which builds the browser app first.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chmod, cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESOURCE_SOURCES } from '@trayful/server';
import { build, type Metafile } from 'esbuild';
import { rollup } from 'rollup';
import { dts } from 'rollup-plugin-dts';
import ts from 'typescript';

const root = fileURLToPath(new URL('../..', import.meta.url));
const cli = path.join(root, 'packages/cli');
const engineClient = path.join(root, 'packages/engine-client/src/index.ts');
const serverApi = path.join(root, 'packages/server/src/public.ts');
const ownerApi = path.join(root, 'packages/owner/src/index.ts');
const out = path.join(cli, 'dist');

/** The oldest Node.js the bundle runs on: `engines.node` in the root package.json. */
const NODE = oldestNode();

interface PackageInfo {
  name: string;
  version: string;
  license: string;
  dir: string;
}

const appDir = path.join(root, RESOURCE_SOURCES.app);
if (!existsSync(path.join(appDir, 'index.html'))) {
  console.error('The browser app is not built. Run `pnpm package`, which builds it first.');
  process.exit(1);
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const metafile = await bundle();
await bundleEngineClient();
declareEngineClient();
const typePeers = await declareServer();
await declareOwner();
await writeLauncher();
for (const [name, from] of Object.entries(RESOURCE_SOURCES)) {
  await cp(path.join(root, from), path.join(out, 'resources', name), { recursive: true });
}
const version = readJson(path.join(cli, 'package.json')).version as string;
await writeFile(
  path.join(out, 'package.json'),
  JSON.stringify(manifest(version, typePeers), null, 2) + '\n',
);
await cp(path.join(cli, 'npm/README.md'), path.join(out, 'README.md'));
await cp(path.join(root, 'LICENSE.md'), path.join(out, 'LICENSE.md'));
await writeFile(
  path.join(out, 'THIRD_PARTY_LICENSES.md'),
  notices(bundledPackages(metafile)) + '\n' + copiedIn(),
);
console.log(`Built trayful ${version} in ${path.relative(root, out)}`);

/**
 * Bundles the CLI (`trayful.mjs`), the server's public API (`server.mjs`) and owner
 * mode (`owner.mjs`) with everything they import, except Node's own modules. The code they share goes into
 * chunks beside them, so an extension, owner mode and the CLI run the same server code. Chunks
 * sit next to the entries because the server finds its resources from its own file.
 */
async function bundle(): Promise<Metafile> {
  const result = await build({
    entryPoints: { trayful: path.join(cli, 'src/main.ts'), server: serverApi, owner: ownerApi },
    outdir: out,
    outExtension: { '.js': '.mjs' },
    chunkNames: 'shared-[hash]',
    splitting: true,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: `node${NODE.major}`,
    // Some dependencies still call require(); give the ES module one.
    banner: {
      js: "import { createRequire as __trayfulRequire } from 'node:module'; const require = __trayfulRequire(import.meta.url);",
    },
    legalComments: 'none',
    metafile: true,
    logLevel: 'warning',
  });
  return result.metafile;
}

/** The engine client, on its own: engines import it, not the CLI. It needs nothing else. */
async function bundleEngineClient(): Promise<void> {
  await build({
    entryPoints: [engineClient],
    outfile: path.join(out, 'engine.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: `node${NODE.major}`,
    legalComments: 'none',
    logLevel: 'warning',
  });
}

/** Type declarations for the engine client, so engines written in TypeScript are checked. */
function declareEngineClient(): void {
  const program = ts.createProgram([engineClient], {
    declaration: true,
    emitDeclarationOnly: true,
    outDir: path.join(out, 'engine'),
    rootDir: path.dirname(engineClient),
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2023,
    lib: ['lib.es2023.d.ts'],
    types: ['node'],
    strict: true,
    skipLibCheck: true,
  });
  const { diagnostics } = program.emit();
  const problems = [...ts.getPreEmitDiagnostics(program), ...diagnostics];
  if (problems.length) {
    const host = {
      getCanonicalFileName: (f: string) => f,
      getCurrentDirectory: () => root,
      getNewLine: () => '\n',
    };
    throw new Error(ts.formatDiagnostics(problems, host));
  }
}

/**
 * Type declarations for `trayful/server`, bundled into one file with the types of
 * core and formats, which are not published on their own. Types from other packages,
 * such as Fastify's, stay imports: an extension that uses them installs them itself.
 * Returns those packages, each with the version range the bundle was built with.
 */
async function declareServer(): Promise<Record<string, string>> {
  const dependencies = readJson(path.join(root, 'packages/server/package.json'))
    .dependencies as Record<string, string>;
  const workspace = Object.keys(dependencies).filter((name) => name.startsWith('@trayful/'));
  const external = Object.keys(dependencies).filter((name) => !workspace.includes(name));
  const bundled = await rollup({
    input: serverApi,
    external: (id) => external.some((name) => id === name || id.startsWith(`${name}/`)),
    plugins: [
      dts({
        tsconfig: path.join(root, 'tsconfig.json'),
        compilerOptions: { paths: sourcePaths(workspace) },
        respectExternal: true,
      }),
    ],
    logLevel: 'silent',
  });
  const { output } = await bundled.write({
    file: path.join(out, 'server/index.d.ts'),
    format: 'es',
  });
  await bundled.close();
  const imported = output.flatMap((chunk) => (chunk.type === 'chunk' ? chunk.imports : []));
  return Object.fromEntries(
    external
      .filter((name) => imported.some((id) => id === name || id.startsWith(`${name}/`)))
      .map((name) => [name, `^${installedVersion(name)}`]),
  );
}

/**
 * Type declarations for `trayful/owner`. Its own types are bundled into one file; the
 * server's, which owner mode only uses, stay an import of `trayful/server`, so the two
 * name the same types, and Fastify's stay an import as they do there.
 */
async function declareOwner(): Promise<void> {
  const bundled = await rollup({
    input: ownerApi,
    external: (id) => id === 'fastify' || id.startsWith('@trayful/server'),
    plugins: [dts({ tsconfig: path.join(root, 'tsconfig.json'), respectExternal: true })],
    logLevel: 'silent',
  });
  await bundled.write({
    file: path.join(out, 'owner/index.d.ts'),
    format: 'es',
    paths: { '@trayful/server/public': 'trayful/server' },
  });
  await bundled.close();
}

/**
 * TypeScript paths from each workspace package's exports straight to its source.
 * Reached through the links in node_modules, TypeScript counts core and formats as
 * external libraries, and the dts plugin then builds a whole TypeScript program for
 * each of their files: over 4 GB of heap, more than a Docker build has, and some
 * types declared twice. With these paths it is one program (about 250 MB).
 */
function sourcePaths(packages: string[]): Record<string, string[]> {
  return Object.fromEntries(
    packages.flatMap((name) => {
      const dir = path.join(root, 'packages', name.replace('@trayful/', ''));
      const exports = readJson(path.join(dir, 'package.json')).exports as Record<string, string>;
      return Object.entries(exports).map(([entry, file]) => [
        path.posix.join(name, entry),
        [path.join(dir, file)],
      ]);
    }),
  );
}

/** The version of one of the server's dependencies that the bundle was built with. */
function installedVersion(name: string): string {
  const from = createRequire(path.join(root, 'packages/server/package.json'));
  return readJson(from.resolve(`${name}/package.json`)).version as string;
}

/**
 * The `trayful` command. It checks the Node version before loading the bundle, so an
 * old Node says what to install instead of failing somewhere inside.
 */
async function writeLauncher(): Promise<void> {
  const launcher = path.join(out, 'trayful.js');
  await writeFile(
    launcher,
    `#!/usr/bin/env node
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < ${NODE.major} || (major === ${NODE.major} && minor < ${NODE.minor})) {
  console.error(
    'Trayful needs Node.js ${NODE.major}.${NODE.minor} or newer, and this is ' + process.version + '.\\n' +
      'Get a current version from https://nodejs.org.',
  );
  process.exit(1);
}
await import('./trayful.mjs');
`,
  );
  await chmod(launcher, 0o755);
}

/**
 * The published package.json. Everything it runs is bundled, so it has no dependencies.
 * The packages whose types `trayful/server` names are optional peers: npm never installs
 * them, but tells an extension's author which versions match the bundle.
 */
function manifest(version: string, typePeers: Record<string, string>): Record<string, unknown> {
  return {
    name: 'trayful',
    version,
    description:
      'A boardgame prototyping table in your browser: describe components in YAML, play with them, let AI agents join over MCP.',
    license: 'FSL-1.1-MIT',
    type: 'module',
    bin: { trayful: 'trayful.js' },
    exports: {
      './engine': { types: './engine/index.d.ts', default: './engine.mjs' },
      './owner': { types: './owner/index.d.ts', default: './owner.mjs' },
      './server': { types: './server/index.d.ts', default: './server.mjs' },
      './package.json': './package.json',
    },
    peerDependencies: typePeers,
    peerDependenciesMeta: Object.fromEntries(
      Object.keys(typePeers).map((name) => [name, { optional: true }]),
    ),
    engines: { node: `>=${NODE.major}.${NODE.minor}` },
    repository: { type: 'git', url: 'git+https://github.com/cverdoes/trayful.git' },
    homepage: 'https://github.com/cverdoes/trayful#readme',
    keywords: ['boardgame', 'prototyping', 'tabletop', 'mcp', 'print-and-play'],
  };
}

/** Packages whose code ended up in the bundle or in the browser app. */
function bundledPackages(metafile: Metafile): PackageInfo[] {
  const dirs = new Set<string>();
  for (const input of Object.keys(metafile.inputs)) {
    const dir = packageDir(path.resolve(root, input));
    if (dir) dirs.add(dir);
  }
  for (const dir of appPackageDirs()) dirs.add(dir);
  // pnpm can install one version in several folders; list each version once.
  const byVersion = new Map<string, PackageInfo>();
  for (const dir of dirs) {
    const info = { ...readJson(path.join(dir, 'package.json')), dir } as PackageInfo;
    byVersion.set(`${info.name}@${info.version}`, info);
  }
  return [...byVersion.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version),
  );
}

/** The installed package a bundled file belongs to, or nothing for this repository's own code. */
function packageDir(file: string): string | undefined {
  if (!file.includes(`${path.sep}node_modules${path.sep}`)) return undefined;
  let dir = path.dirname(file);
  while (
    !existsSync(path.join(dir, 'package.json')) ||
    !readJson(path.join(dir, 'package.json')).name
  ) {
    dir = path.dirname(dir);
  }
  return dir;
}

/** Runtime dependencies of the browser app, which Vite bundles separately. */
function appPackageDirs(): string[] {
  const listing = execFileSync(
    'pnpm',
    ['licenses', 'list', '--prod', '--json', '--filter', '@trayful/app'],
    // On Windows pnpm is a .cmd file, which only a shell can run.
    { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' },
  );
  const byLicense = JSON.parse(listing) as Record<string, { name: string; paths: string[] }[]>;
  return Object.values(byLicense)
    .flat()
    .filter((entry) => !entry.name.startsWith('@types/'))
    .flatMap((entry) => entry.paths);
}

/** Every bundled package's licence text, as their licences ask when redistributing. */
function notices(packages: PackageInfo[]): string {
  const sections = packages.map(({ name, version, license, dir }) => {
    const text = licenceText(dir) ?? `Licensed under ${license}; no licence file is included.`;
    return `## ${name} ${version}\n\nLicence: ${license}\n\n\`\`\`text\n${text.trim()}\n\`\`\`\n`;
  });
  return `# Third-party licences\n\nTrayful bundles these packages. Their licences follow.\n\n${sections.join('\n')}`;
}

/** The notices for material copied into the source, such as icons and a typeface, under the packages'. */
function copiedIn(): string {
  const text = readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), 'utf8');
  // Its headings go one level down, under the packages' own title.
  return text.replaceAll(/^#/gm, '##');
}

function licenceText(dir: string): string | undefined {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
  return file ? readFileSync(path.join(dir, file), 'utf8') : undefined;
}

function oldestNode(): { major: number; minor: number } {
  const engines = readJson(path.join(root, 'package.json')).engines as { node: string };
  const [, major, minor] = /^>=(\d+)\.(\d+)/.exec(engines.node) ?? [];
  if (!major || !minor) throw new Error(`Cannot read engines.node "${engines.node}".`);
  return { major: Number(major), minor: Number(minor) };
}

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
}
