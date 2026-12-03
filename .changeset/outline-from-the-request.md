---
'chiltepin-core': minor
'chiltepin': minor
'chiltepin-studio': minor
---

A doc takes its outline from the request and its facts. Whole-document templates are removed everywhere, because an agent or an author filled in another system's sections.

**Breaking.** `chiltepin-core` no longer exports `DOC_TEMPLATES`, `DOC_TEMPLATE_INFO`, `isDocTemplate`, the type `DocTemplateInfo`, or `lintTemplateEcho`. `check` no longer reports `W_TEMPLATE_ECHO` (new in 0.26.0): with no template to copy from, the lint has nothing to find. `chiltepin new adr` (and `runbook`, `design-doc`, `deck`, and the other 14 names) now exits 2 with "Unknown block type". `chiltepin new <type>` still scaffolds one block, and the bare command lists or picks blocks by family. An `audit --json` recommendation has no `template` field. Studio ignores a `?template=<name>` link and opens the library.

The skill:

- `reference/recipes.md` and `reference/derivations/` are deleted. `reference/outline.md` replaces them: what the request fixes and what the author decides, five moves from the request to an outline, rules for the order of sections (answer, proof, detail, next; whole before part; define before use; normal path before failure), rules for where each thing sits on the page, the order to write nodes, actors, and rows in (the renderer reads it), how to improve on the request without inventing facts, and endings by what the reader does next.
- `SKILL.md` step 1 reads the request for what it fixes (scope, named sections, order, nouns, size) before it reads it for facts. Step 2 builds the outline from the reader's questions and never adds a section because a kind of doc usually has one. Step 6 checks that each section the request names is there, in its order. The hand-off says what was added and what was cut.
- `intake.md` asks for the facts each reader question needs, in one table, in place of a checklist per kind of doc. `writing.md` bans slot headings ("Context", "Overview", "Consequences") and makes `meta.tag` a label that never sets the outline. The eight steps in `system-design.md` are the order of reasoning, not the sections of the doc.
- The single-file `chiltepin skill` now holds every reference file.
- A blind eval of the new text (11 cases, old skill against new, one build) found five faults, and the skill now has a rule for each. A one-diagram request gets `meta` and that one block, with no heading and no prose. A section the request names keeps its name, and the claim follows it. A number in the opening or in a heading equals the number in the block under it. Open decisions go in a table with an owner column, never in a `faq`, which hides its answers. An "(assumed)" mark goes in a `note`, never in a diagram label or a heading. The doc never mentions "the request" or "the thread".

Studio: "+ New doc" is one field, the name. The dialog checks the name while it is open — a character a file name cannot hold, or a doc that exists (case ignored) — and shows the reason under the field. It stays open when the write fails, so the typed name is never lost. The OpenAPI import dialog uses the same check. A new doc's title is quoted, so a doc named `2026`, `1.0`, or `null` gets a title and no schema error.
