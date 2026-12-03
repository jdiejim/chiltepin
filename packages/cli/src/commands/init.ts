/**
 * `chiltepin init` — scaffold a new Chiltepin project in the current directory:
 * the config file and two starter docs. Nothing else.
 *
 * The authoring skill is not copied here. It installs into any agent with one
 * command — `npx skills add jdiejim/chiltepin` — and lives once, in the
 * repository's `skills/chiltepin/` folder. This module still knows where that
 * folder is (packaged as `templates/skill/`, or the repo copy when running
 * from source) for the two consumers that need the whole skill as one
 * document: `chiltepin skill` and the MCP server's embed.
 */

import { cp, mkdir, readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findConfig, loadConfig } from '../io/config.js';

/**
 * The skill's reference files, in stitch order (hub first, then the block
 * families, the outline method, and the authoring guidance). `chiltepin skill`
 * and the MCP embed concatenate exactly this list, which is every reference
 * file the skill has: the single-file form is the whole skill.
 *
 * This is the one list of skill reference files the CLI stitches for `chiltepin skill`.
 */
export const SKILL_REFERENCE_FILES: readonly string[] = [
  'reference/blocks/narrative.md',
  'reference/blocks/tables-data.md',
  'reference/blocks/api.md',
  'reference/blocks/architecture.md',
  'reference/blocks/flows.md',
  'reference/blocks/data-model.md',
  'reference/blocks/charts-overviews.md',
  'reference/blocks/planning.md',
  'reference/blocks/business.md',
  'reference/blocks/design-system.md',
  'reference/blocks/algorithms.md',
  'reference/blocks/agentic.md',
  'reference/blocks/quality.md',
  'reference/outline.md',
  'reference/kit.md',
  'reference/patterns.md',
  'reference/patterns-design.md',
  'reference/mermaid.md',
  'reference/writing.md',
  'reference/check.md',
  'reference/system-design.md',
  'reference/c4.md',
  'reference/decks.md',
  'reference/layouts.md',
  'reference/intake.md',
  'reference/organizing.md',
  'reference/style-ste.md',
];

/** The hub + its references, in stitch order. */
const SKILL_FILES: readonly string[] = ['SKILL.md', ...SKILL_REFERENCE_FILES];

/** Files `chiltepin init` writes, template-relative = repo-relative. */
const BASE_FILES: readonly string[] = [
  'chiltepin.config.json',
  'docs/getting-started.md',
  'docs/tutorial.md',
];

/**
 * Resolves the templates directory packaged with the CLI.
 *
 * Walks up from this module's location looking for a `templates` sibling.
 * Works for both `dist/bin.js` (one level up) and source layout
 * (`src/commands/init.ts`, two levels up).
 */
export function templatesDir(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, 'templates');
    if (existsSync(candidate) && statSync(candidate).isDirectory()) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error(`Could not locate chiltepin/cli templates directory near ${import.meta.url}`);
}

/**
 * Resolves the authoring skill folder: the packaged copy (`templates/skill`,
 * written by `scripts/sync-skill.mjs` at build time) or, when running from the
 * repository, the single source at `skills/chiltepin/`.
 */
export function skillDir(): string {
  // Inside this monorepo (a `pnpm-workspace.yaml` beside `skills/`) the repo
  // copy wins, so an edited skill never hides behind a stale build-time copy.
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    const candidate = join(dir, 'skills', 'chiltepin');
    if (existsSync(join(candidate, 'SKILL.md')) && existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      return candidate;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const packaged = join(templatesDir(), 'skill');
  if (existsSync(join(packaged, 'SKILL.md'))) return packaged;
  throw new Error('Could not locate the Chiltepin skill (templates/skill or skills/chiltepin)');
}

/**
 * Stitches the skill hub + every reference file (in {@link SKILL_REFERENCE_FILES}
 * order) into one self-contained markdown document, for consumers with no
 * filesystem beside the skill: `chiltepin skill` and the MCP server's embed. The
 * hub's "live beside this file" pointer language is rewritten since the
 * references follow inline.
 */
export async function stitchSkill(srcRoot: string = skillDir()): Promise<string> {
  const parts = await Promise.all(SKILL_FILES.map((f) => readFile(resolve(srcRoot, f), 'utf8')));
  return (parts.map((p) => p.trimEnd()).join('\n\n---\n\n') + '\n').replaceAll(
    'live beside this file — read them on demand',
    'are included in full below — read them on demand',
  );
}

interface InitOptions {
  readonly cwd: string;
  /** Overwrite files that already exist. Default: false (skip with a notice). */
  readonly force?: boolean;
}

export interface InitResult {
  readonly created: readonly string[];
  readonly skipped: readonly string[];
}

/**
 * Scaffolds a Chiltepin project into `cwd`: the config and the two starter
 * docs. Existing files are skipped unless `force: true`. Returns the
 * created/skipped relative paths for reporting.
 *
 * A project that already has a config under another name
 * (`chiltepin.config.yml`, a legacy `avodado.config.*`) keeps it: a new
 * `chiltepin.config.json` would load first and replace its settings. The
 * starter docs go into the docs folder the project's config names.
 */
export async function runInit(opts: InitOptions): Promise<InitResult> {
  const srcRoot = templatesDir();
  const created: string[] = [];
  const skipped: string[] = [];
  const existing = findConfig(opts.cwd);
  let docsDir = 'docs';
  for (const rel of BASE_FILES) {
    const isConfig = !rel.startsWith('docs/');
    // The config comes first in BASE_FILES, so the docs folder is known
    // before the first starter doc is placed.
    const target = isConfig ? rel : posix.join(docsDir.replace(/\\/g, '/'), rel.slice('docs/'.length));
    const dst = resolve(opts.cwd, target);
    if (isConfig && existing !== undefined && existing !== rel) {
      skipped.push(existing); // the config the project already has
    } else if (existsSync(dst) && opts.force !== true) {
      skipped.push(target);
    } else {
      await mkdir(dirname(dst), { recursive: true });
      await cp(resolve(srcRoot, rel), dst);
      created.push(target);
    }
    if (isConfig) {
      try {
        docsDir = (await loadConfig(opts.cwd)).docsDir;
      } catch {
        /* a config that does not load: keep the default folder */
      }
    }
  }
  return { created, skipped };
}
