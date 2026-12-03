/**
 * `chiltepin new [type]` — a single-block scaffold (`chiltepin new sequence`),
 * resolved by block type; bare `chiltepin new` in a TTY opens an Ink picker of
 * the blocks, grouped by family.
 *
 * There are no whole-document templates. A doc takes its outline from the
 * facts it has to carry, so a pre-built ADR or runbook skeleton only gives
 * the author another system's sections to fill in.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import React, { useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import SelectInput from 'ink-select-input';
import {
  BLOCK_TEMPLATES,
  BLOCK_DESCRIPTIONS,
  BLOCK_FAMILIES,
  familyBlocks,
  type BlockFamily,
  type BlockType,
} from 'chiltepin-core';
import { assertWritable } from '../io/write.js';

/**
 * Returns the template string for a block type. No scaffold `## <type>`
 * heading: the skill's authoring rule is that headings state what the reader
 * sees (never the block type), and the example block's own title already
 * names the section — a type heading would just near-duplicate it (the
 * renderer would suppress one of them anyway).
 */
export function templateFor(type: BlockType): string {
  return `\`\`\`meta\ntitle: New document\ntag: DRAFT\n\`\`\`\n\n${BLOCK_TEMPLATES[type]}`;
}

/**
 * Writes a new doc to `out`: a cover plus the scaffold of one block type.
 * Returns the absolute path written.
 *
 * A scaffold is a starting point, never a replacement: an existing file at
 * `out` is left alone and the call throws unless `force` is set.
 */
export async function writeNewDoc(opts: {
  cwd: string;
  type: BlockType;
  out: string;
  force?: boolean;
}): Promise<string> {
  const outAbs = resolve(opts.cwd, opts.out);
  assertWritable(outAbs, opts.force === true ? { force: true } : {});
  await mkdir(dirname(outAbs), { recursive: true });
  await writeFile(outAbs, templateFor(opts.type), 'utf8');
  return outAbs;
}

interface PickerProps {
  /** Called once with the picked block type. */
  readonly onPick: (type: BlockType) => void;
}

/**
 * Ink picker for bare `chiltepin new` — the block families, then the blocks
 * of the chosen one. `q`/escape cancels; the caller decides what to do with
 * the picked type.
 */
export function NewPickerApp({ onPick }: PickerProps): React.JSX.Element {
  const { exit } = useApp();
  const [section, setSection] = useState<'top' | BlockFamily>('top');

  useInput((input, key) => {
    if (input === 'q' || key.escape) exit();
  });

  if (section === 'top') {
    const items = BLOCK_FAMILIES.map((f) => ({
      label: `${f.label} — ${familyBlocks(f.id).length} blocks`,
      value: f.id,
    }));
    return (
      <Box flexDirection="column">
        <Text bold>
          Which kind of block? <Text dimColor>(↑↓ move · enter · q to quit)</Text>
        </Text>
        <SelectInput items={items} onSelect={(item) => setSection(item.value)} />
      </Box>
    );
  }

  const pick = (type: BlockType): void => {
    onPick(type);
    exit();
  };

  const blocks = familyBlocks(section);
  const width = Math.max(...blocks.map((t) => t.length)) + 1;
  const items = blocks.map((t) => ({
    label: `${t.padEnd(width)} ${BLOCK_DESCRIPTIONS[t]}`,
    value: t,
  }));
  return (
    <Box flexDirection="column">
      <Text bold>
        Blocks · {BLOCK_FAMILIES.find((f) => f.id === section)?.label ?? section}{' '}
        <Text dimColor>(↑↓ move · enter · q to quit)</Text>
      </Text>
      <SelectInput items={items} onSelect={(item) => pick(item.value)} />
    </Box>
  );
}
