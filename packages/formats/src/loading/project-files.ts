// Reading a project's files while loading it, and collecting what is wrong with them.
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { glob, isDynamicPattern } from 'tinyglobby';
import type { Diagnostic } from '../diagnostics.js';
import { byCodeUnit } from '../order.js';
import { outsideMessage, projectPath } from './paths.js';
import { SourceFile } from './source.js';

/** The files of one project being loaded, and the diagnostics found so far. */
export class ProjectFiles {
  readonly diagnostics: Diagnostic[] = [];
  private readonly sources = new Map<string, SourceFile>();

  constructor(readonly dir: string) {}

  /** A YAML file, parsed; undefined (with an error) when it cannot be read. */
  async read(file: string): Promise<SourceFile | undefined> {
    const full = projectPath(this.dir, file);
    if (!full) {
      this.error(file, outsideMessage(file));
      return undefined;
    }
    try {
      const source = await SourceFile.read(full, file);
      this.sources.set(file, source);
      return source;
    } catch (err) {
      // Node's own message names the full path on the computer; the file's name says enough.
      const { code, message } = err as NodeJS.ErrnoException;
      if (code === 'ENOENT') this.error(file, 'File not found.');
      else
        this.error(
          file,
          code ? `Could not read file (${code}).` : `Could not read file: ${message}`,
        );
      return undefined;
    }
  }

  /**
   * The text of a file the project names, such as a CSV file, or why there is none: it
   * is outside the project folder, or not there.
   */
  async readText(file: string): Promise<{ text: string } | { problem: 'outside' | 'missing' }> {
    const full = projectPath(this.dir, file);
    if (!full) return { problem: 'outside' };
    try {
      return { text: await readFile(full, 'utf8') };
    } catch {
      return { problem: 'missing' };
    }
  }

  /** A file read earlier. */
  source(file: string): SourceFile {
    return this.sources.get(file)!;
  }

  /** Whether a file the project names is there; never true for one outside the project folder. */
  async exists(file: string): Promise<boolean> {
    const full = projectPath(this.dir, file);
    if (!full) return false;
    try {
      await access(full);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * The files matching each pattern, reporting patterns that match nothing, and those
   * that lead outside the project folder, whose matches out there are left out.
   */
  async expandGlobs(
    patterns: string[],
    source: SourceFile,
    at: (string | number)[],
  ): Promise<string[]> {
    const files: string[] = [];
    for (const [i, pattern] of patterns.entries()) {
      const matches = await this.match(pattern);
      const inside = matches.filter((file) => projectPath(this.dir, file));
      if (inside.length < matches.length) {
        this.diagnostics.push(source.diagnostic([...at, i], outsideMessage(pattern)));
      } else if (matches.length === 0) {
        this.diagnostics.push(source.diagnostic([...at, i], `No files match "${pattern}".`));
      }
      files.push(...inside.toSorted(byCodeUnit));
    }
    return [...new Set(files)];
  }

  /** Every file a pattern matches, wherever it is. */
  private async match(pattern: string): Promise<string[]> {
    if (isDynamicPattern(pattern))
      return glob(pattern, { cwd: this.dir, expandDirectories: false });
    try {
      await access(path.resolve(this.dir, pattern));
      return [pattern];
    } catch {
      return [];
    }
  }

  error(file: string, message: string, extra: Partial<Diagnostic> = {}): void {
    this.diagnostics.push({ severity: 'error', file, message, ...extra });
  }

  /** Records problems with a file's data, each at its path inside the file. */
  report(
    file: string,
    at: (string | number)[],
    problems: { path: (string | number)[]; message: string }[],
  ): void {
    const source = this.source(file);
    for (const p of problems)
      this.diagnostics.push(source.diagnostic([...at, ...p.path], p.message));
  }
}
