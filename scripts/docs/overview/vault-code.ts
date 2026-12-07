/**
 * The vault's notes about the code: one for each package, module, table command,
 * WebSocket message, MCP tool, HTTP route, CLI command and library, and an index note
 * for each of those folders.
 */
import { sourceUrl } from './pages-code.js';
import type { Decl, Member, Model, ModuleInfo, Variant } from './model.js';
import { notePath, wikilink, type VaultRegistry } from './vault-links.js';
import { cell, convertMarkdown, list, note, type Converter, type Note } from './vault-markdown.js';

function modulePath(model: Model, id: string): string {
  return model.modules.find((m) => m.id === id)?.path ?? '';
}

function moduleLink(id: string): string {
  return wikilink({ note: notePath.module(id), label: id });
}

function membersTable(members: Member[] | undefined): string {
  if (!members?.length) return '';
  const rows = members.map(
    (m) => `| \`${m.name}${m.optional ? '?' : ''}\` | \`${cell(m.type)}\` | ${cell(m.doc)} |`,
  );
  return ['| Name | Type | What it is |', '| --- | --- | --- |', ...rows].join('\n');
}

function declSection(model: Model, m: ModuleInfo, d: Decl): string {
  const where = `[line ${d.line}](${sourceUrl(model, m.path, d.line)})`;
  const variants = (d.variants ?? []).map(
    (v) => `- \`${v.tag}\`${v.doc ? `: ${v.doc.split('\n').join(' ')}` : ''}`,
  );
  return [
    `## ${d.name}`,
    `_${d.exported ? 'exported ' : ''}${d.kind}_ · ${where}`,
    '```ts\n' + d.signature + '\n```',
    d.doc ?? '',
    membersTable(d.members),
    variants.length > 0 ? `Cases:\n\n${variants.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function moduleNote(model: Model, m: ModuleInfo): Note {
  const layer = model.packages.find((p) => p.name === m.pkg)?.layer;
  const libraries = m.external
    .filter((name) => model.libraries.some((l) => l.name === name))
    .map((name) => wikilink({ note: notePath.library(name), label: name }));
  const body = [
    `# ${m.id}`,
    m.purpose ?? '_No opening comment._',
    `Package ${wikilink({ note: notePath.pkg(m.pkg), label: m.pkg })} · ${m.lines} lines · [source](${sourceUrl(model, m.path)})`,
    `**Imports:**\n\n${list(m.imports.map(moduleLink))}`,
    `**Imported by:**\n\n${list(m.importedBy.map(moduleLink))}`,
    libraries.length > 0 ? `**Libraries:** ${libraries.join(', ')}` : '',
    ...m.decls.map((d) => declSection(model, m, d)),
  ];
  return note(
    notePath.module(m.id),
    { tags: ['module', `package/${m.pkg}`], aliases: [m.id], package: m.pkg, layer, path: m.path },
    body.filter(Boolean).join('\n\n'),
  );
}

/** The modules of a package, grouped by the folder they are in. */
function modulesByFolder(modules: string[]): string {
  const folders = new Map<string, string[]>();
  for (const id of modules) {
    const folder = id.split('/').slice(1, -1).join('/') || '.';
    folders.set(folder, [...(folders.get(folder) ?? []), id]);
  }
  return [...folders]
    .map(
      ([folder, ids]) =>
        `### ${folder === '.' ? 'src' : `src/${folder}`}\n\n${list(ids.map(moduleLink))}`,
    )
    .join('\n\n');
}

function packageNotes(model: Model, conv: Converter): Note[] {
  const pkgLink = (name: string) => wikilink({ note: notePath.pkg(name), label: name });
  return model.packages.map((p) => {
    const uses = Object.entries(p.uses).map(
      ([name, count]) => `${pkgLink(name)} (${count} imports)`,
    );
    const usedBy = model.packages.filter((o) => o.uses[p.name]).map((o) => pkgLink(o.name));
    const body = [
      `# ${p.npmName}`,
      convertMarkdown(conv, `packages/${p.name}/README.md`, p.summary),
      `Layer ${p.layer}: lower layers may not import higher ones.`,
      `**Uses:**\n\n${list(uses)}`,
      `**Used by:**\n\n${list(usedBy)}`,
      `## Modules\n\n${modulesByFolder(p.modules)}`,
    ];
    return note(notePath.pkg(p.name), { tags: ['package'], layer: p.layer }, body.join('\n\n'));
  });
}

function variantNotes(
  model: Model,
  decl: string,
  place: (tag: string) => string,
  tag: string,
): Note[] {
  const m = model.modules.find(
    (x) => x.pkg === 'core' && x.decls.some((d) => d.name === decl && d.variants),
  );
  if (!m) return [];
  const variants: Variant[] = m.decls.find((d) => d.name === decl)?.variants ?? [];
  return variants.map((v) =>
    note(
      place(v.tag),
      { tags: [tag], aliases: [v.tag] },
      [
        `# ${v.tag}`,
        v.doc ?? '',
        `A case of ${wikilink({ note: notePath.module(m.id), heading: decl, label: decl })}, [line ${v.line}](${sourceUrl(model, m.path, v.line)}).`,
        membersTable(v.members),
      ]
        .filter(Boolean)
        .join('\n\n'),
    ),
  );
}

function toolNotes(model: Model): Note[] {
  return model.tools.map((t) =>
    note(
      notePath.tool(t.name),
      { tags: ['mcp-tool'], aliases: [t.title ?? t.name] },
      [
        `# ${t.name}`,
        t.title ? `**${t.title}**` : '',
        t.description,
        `Defined in ${moduleLink(t.group)}.`,
        membersTable(t.inputs) || '_Takes no input._',
      ]
        .filter(Boolean)
        .join('\n\n'),
    ),
  );
}

function routeNotes(model: Model): Note[] {
  return model.routes.map((r) =>
    note(
      notePath.route(r.method, r.path),
      { tags: ['route'], aliases: [`${r.method} ${r.path}`] },
      [
        `# ${r.method} ${r.path}`,
        r.doc ?? '',
        `Registered in ${moduleLink(r.module)}, [line ${r.line}](${sourceUrl(model, modulePath(model, r.module), r.line)}).`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    ),
  );
}

function cliNotes(model: Model): Note[] {
  return model.cli.map((c) =>
    note(
      notePath.cli(c.name),
      { tags: ['cli'] },
      `# trayful ${c.name}\n\n${c.text}\n\n\`\`\`text\n${c.usage}\n\`\`\`\n\nParsed and run in ${moduleLink('cli/index.ts')}.`,
    ),
  );
}

function libraryNotes(model: Model, registry: VaultRegistry): Note[] {
  const why = wikilink(registry.get('concept:technology')!);
  return model.libraries.map((l) => {
    const owners = l.usedBy.map((u) => {
      const who =
        u.owner === 'repository'
          ? 'the repository'
          : wikilink({ note: notePath.pkg(u.owner), label: u.owner });
      return `${who}${u.dev ? ' (to develop)' : ''}`;
    });
    return note(
      notePath.library(l.name),
      { tags: ['library'], aliases: [l.name], version: l.version },
      [
        `# ${l.name}`,
        `Version \`${l.version}\` · [on npm](https://www.npmjs.com/package/${l.name}) · why: ${why}`,
        `**Declared by:**\n\n${list(owners)}`,
        `**Imported by:**\n\n${list(l.importedBy.map(moduleLink))}`,
      ].join('\n\n'),
    );
  });
}

/** An index note listing every note of one folder. */
function indexNote(folder: string, lead: string, items: Note[]): Note {
  const links = items.map((n) => wikilink({ note: n.path, label: n.path.split('/').pop()! }));
  return note(
    notePath.index(folder),
    { tags: ['index'] },
    `# ${folder}\n\n${lead}\n\n${list(links)}`,
  );
}

/** Every note about the code, with an index note for each folder. */
export function codeNotes(model: Model, conv: Converter): Note[] {
  const { registry } = conv;
  const commands = variantNotes(model, 'Command', notePath.command, 'command');
  const client = variantNotes(
    model,
    'ClientMessage',
    (t) => notePath.message('client', t),
    'message',
  );
  const server = variantNotes(
    model,
    'ServerMessage',
    (t) => notePath.message('server', t),
    'message',
  );
  const groups: [string, string, Note[]][] = [
    ['Packages', 'The packages, lowest layer first.', packageNotes(model, conv)],
    [
      'Modules',
      'Every source file, one note each.',
      model.modules.map((m) => moduleNote(model, m)),
    ],
    [
      'Commands',
      `Every change to a table is one of these, applied by ${wikilink(registry.get('core:applyCommand')!)}.`,
      commands,
    ],
    [
      'Messages',
      'What the browser and engines send over the WebSocket (client), and what the server sends back (server).',
      [...client, ...server],
    ],
    ['MCP tools', 'The tools an agent uses, over `trayful mcp` or `POST /mcp`.', toolNotes(model)],
    ['Routes', 'The HTTP routes the server registers.', routeNotes(model)],
    ['CLI', 'The commands of the `trayful` command line.', cliNotes(model)],
    [
      'Libraries',
      'The libraries from npm the packages and tooling depend on.',
      libraryNotes(model, registry),
    ],
  ];
  return groups.flatMap(([folder, lead, notes]) => [indexNote(folder, lead, notes), ...notes]);
}
