/**
 * The render gate: a block whose data holds a value of the wrong type is not
 * drawn.
 *
 * A renderer reads its data as the schema types it: an enum goes into a class
 * name, a number into a coordinate or a `style`. The parser normalizes block
 * data but does not validate it, and the page, the deck and the Studio canvas
 * render documents that `chiltepin check` still flags. So a string where the
 * schema says "one of these words" or "a number" would reach an attribute as
 * the author typed it. The gate runs the block's schema once per dispatch and
 * refuses the block when a value that is PRESENT has the wrong type.
 *
 * Everything else keeps rendering as before: an unknown key, a list that is
 * too short or too long, a number out of range or not whole, a missing or
 * empty field, and every cross-field rule. A draft is still a picture.
 */

import { blockRegistry, type BlockType } from 'chiltepin-core';
import { escapeHtml } from './escape.js';

/** The part of a schema issue the gate reads. */
interface Issue {
  readonly code: string;
  readonly path: ReadonlyArray<string | number>;
  readonly expected?: unknown;
  readonly received?: unknown;
  readonly unionErrors?: ReadonlyArray<{ readonly issues: readonly Issue[] }>;
}

/** The issue codes that say "this value is not the type the renderer reads". */
const TYPE_CODES: ReadonlySet<string> = new Set([
  'invalid_type',
  'invalid_enum_value',
  'invalid_literal',
  'invalid_union',
  'invalid_union_discriminator',
  'invalid_date',
]);

/**
 * True when `issue` reports a present value of the wrong type. A missing or
 * empty field (`undefined`, `null`) and a number that is not whole carry no
 * text of their own, so they are not a fault here. A union is at fault only
 * when every one of its branches is.
 */
function isTypeFault(issue: Issue): boolean {
  if (!TYPE_CODES.has(issue.code)) return false;
  if (issue.code === 'invalid_union') {
    return (issue.unionErrors ?? []).every((branch) => branch.issues.some(isTypeFault));
  }
  if (issue.code === 'invalid_type') {
    if (issue.received === 'undefined' || issue.received === 'null') return false;
    if (issue.expected === 'integer' && issue.received === 'float') return false;
  }
  return true;
}

/** True when `type` names a block the registry knows (never a prototype key). */
export function isBlockType(type: string): type is BlockType {
  return Object.hasOwn(blockRegistry, type);
}

/**
 * The data path of the first value of the wrong type in a block's data, or
 * `undefined` when the block is safe to draw. A schema check that throws
 * counts as a fault at the root: the data could not be vouched for.
 *
 * @param kind - The block's canonical type.
 * @param data - The block's normalized data, as its renderer receives it.
 */
export function typeFault(kind: BlockType, data: unknown): string | undefined {
  let issues: readonly Issue[];
  try {
    const result = blockRegistry[kind].schema.safeParse(data);
    if (result.success) return undefined;
    issues = result.error.issues as readonly Issue[];
  } catch {
    return '';
  }
  const fault = issues.find(isTypeFault);
  return fault === undefined ? undefined : fault.path.join('.');
}

/** The error box that stands in for a block the gate refused. One line, all of it escaped. */
export function typeFaultBox(kind: string, path: string): string {
  const where = path === '' ? 'its body' : `\`${path}\``;
  return (
    `<div class="err">${escapeHtml(kind)} block — not drawn: the value at ${escapeHtml(where)} has the wrong type. ` +
    `Run \`chiltepin check\` to see the fix.</div>`
  );
}

/**
 * Draws a block through the gate: `render()` when every present value has
 * the type its schema names, else the error box.
 *
 * @param kind - The block's canonical type.
 * @param data - The data `render` is about to read.
 * @param render - Draws the block.
 */
export function gated(kind: BlockType, data: unknown, render: () => string): string {
  const path = typeFault(kind, data);
  return path === undefined ? render() : typeFaultBox(kind, path);
}
