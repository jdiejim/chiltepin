---
'chiltepin-core': minor
'chiltepin-render': minor
'chiltepin': minor
'chiltepin-studio': minor
---

A review of all four packages found 66 defects, each reproduced before its fix. Every fix has a regression test.

**Security**

- A Markdown link or image target is escaped for its attribute, and the scheme test reads the URL as a browser does. `[x](<foo" onmouseover="…">)`, `&#106;avascript:`, and a tab inside `javascript:` no longer reach the page. This matters most for a Studio share link.
- The renderer does not draw a block whose data holds a value of the wrong type (a string where the schema says an enum or a number). Such a value reached an HTML attribute as typed. The block shows a one-line error box that names the field. A draft with an unknown key, a missing field, or a list that is too long still draws.
- `chiltepin studio` answers only when the `Host` header is `localhost`, a `.localhost` name, or an IP address. A write must come from the studio's own origin and must be `application/json`. A symlink inside the docs folder no longer lets the API read or write outside it.
- `chiltepin serve` listens on 127.0.0.1 only.

**`check` no longer reports a pass it did not earn**

- `chiltepin check docs` (a folder) checks every `.md` file below it. It checked 0 files and exited 0.
- A path with parentheses or brackets (`docs/api (v2).md`) is that file, not a glob. An argument that matches no file exits 2.
- A plain code fence (` ```ts `, ` ```sql `, ` ```yaml `) no longer warns `W_SUSPECT_BLOCK` with "Did you mean `c4`?". A real near miss (`sequnce`, `flwo`) still warns.
- A `{ … }` line inside a `code: |` or `body: >` scalar is no longer rewritten before the parse.
- A typed fence shown as an example inside a longer or tilde fence is prose. It was validated, and its `id` collided with the real block.
- A link in a table cell or in exhibit text is checked (`E_DANGLING_LINK`).
- `W_DUP_EDGE` reads `step` and `kind`, so two numbered steps on one hop, or a solid and a dashed edge, are not a duplicate. `W_ERROR_INTO_SUCCESS` is silent for an end that reads as a failure.
- New `E_PAGE_COLLISION`: `docs/index.md` and the site index, or `foo.slides.md` and the deck of `foo.md`, need one output page. `check` reports it; `build` leaves the later doc out and exits 1. The doc replaced the other page in silence.
- A `gantt` task outside its `periods`, and exhibit side notes that span more rows than the matrix has, are `E_SCHEMA`.
- A nested `block.type` such as `constructor` is an `E_SCHEMA` "Unknown block type". It made `check` throw.

**Rendering**

- In a deck, the second `sequence`, `uml`, `felogic`, `usecase`, or `block` with paths keeps its arrowheads. Every fixed-id marker now lives in the shared defs.
- A `chart` with `kind: waterfall` and no `unit` prints no "ms". The old ` ```waterfall ` fence keeps it.
- A chart prints a value under 0.005 with its digits, not "0". A chart with more values than labels draws all of them.
- A `gantt` span under 1 draws to scale. A bar past either end stops inside the plot with a chevron. Flags that share a date no longer print on top of each other. A lone category gets its legend.
- A deck with no headings shows each block's `lede` and the exhibit `tag`. A code slide of 17 lines or more splits into two columns.
- An exhibit keeps a side note past the last row, and `layout: grid` honours a `cols` list.
- A cell or id spelled `constructor`, an empty id, all-zero `percentiles`, and a `uml` with no classes no longer break the page.

**CLI**

- `chiltepin html notes.markdown` (any input that does not end in `.md`) wrote the HTML over the source. The export now takes the extension at the end and never replaces its input.
- A file with a UTF-8 byte order mark renders the same in `html`, `pdf`, `review`, `shots`, and Studio as it does in `check` and `build`.
- A PDF, a preview, `review`, and `shots` show local images. A `%20` in an image path finds its file.
- `init` does not write a second config beside an existing `chiltepin.config.yml`, and it puts the starter docs in the configured docs folder.
- `serve` and `studio` read the config again when it changes. Studio's built site follows a save at once, and it starts when the docs folder is created later.
- `E_RENDER` names the block that failed, not an empty block before it.
- A subcommand refuses extra arguments. `chiltepin sync` with no subcommand exits 1.
- The first-run Chromium download prints to stderr, so `--json` output stays JSON.

**Studio: no lost work**

- Switching docs, creating a doc, or importing one saves the open doc first. With autosave off, the review dialog opens, and Apply saves and then goes. A click on the doc that is already open no longer reloads it over unsaved edits. The browser asks before it closes a tab with unsaved work.
- A file that left the disk raises a banner with "Close doc" and "Recreate file". The app went blank.
- A change on disk that arrives while a paragraph is open for edit waits until the edit ends. The draft was written over another paragraph.
- Undo history restarts when the doc reloads from disk, so ⌘Z cannot erase another writer's change. Undo back to the saved text reads as saved.
- A field edit in the Edit Sheet on a terse item (`Auth --> App: 200 ok`) keeps the line terse and valid. It wrote a second key under the item, and Done saved the broken block.
- Enter in a table grid keeps the cell just typed. Add row, remove row, a reorder, and a delete keep every other item's line and comment.
- A delete from the keyboard, the hover x, the editor, or a pen scribble also removes the edges, messages, and relations that name the item, and is refused below the schema minimum.

**Studio: the keyboard and the canvas**

- Toolbar buttons work on a paragraph. "Move down" on a block between two paragraphs lands one slot down. A dropped file lands at the gap under the pointer.
- Esc closes one layer per press. Enter in the delete popover activates the focused button, and ⌫ typed in a field no longer confirms the delete. Option+arrow in a text field moves the caret, not the part.
- The Edit Sheet follows its block when the block moves, and closes when the block is deleted.
- The context menu takes keyboard focus. The block library's Enter and Tab work with a block selected. The micro-editor on a node opens on its name.
- A column header moves its whole column in `matrix`, `heatmap`, `journey`, `statustable`, and `storymap`. A single cell of an aligned row cannot be deleted or swapped on its own.
- A drop in a wrapped list (`team`, `stats`) lands where the indicator shows. A new node never lands on an occupied cell.
- A sequence message in the form has no Simple/Detailed toggle, and "+ Add message" adds a real message. A colour field accepts hue names, and the colour well writes nothing until a colour is picked.
- "+ New doc" and the OpenAPI import are real modals. They drew inside the Edit Sheet's docked column, cut off at the right edge. A new doc opens on the canvas.
- After the event stream reconnects, the open doc is read again. At 820 px and below, the status text shows while a doc is unsaved, saving, or in conflict.

**A string field keeps the spelling of a number**

- `id: 01` is the id `01`, `tech: 3.10` is `3.10`, `version: 1.0` is `1.0`, and `label: True` is `True`. YAML read each as a number or a boolean, and the string field took `1`, `3.1`, `1`, and `true`. A node `id: 01` then did not match the terse edge `01 -> 02`, and both nodes warned `W_ORPHAN_NODE`. A terse label after a colon (`a -> b: 2.0`) keeps its spelling too.
- A number field and a field that takes a string or a number (a table cell, a `stats` value) read the number as before. Quote a table cell to keep its text.
- An edit keeps the spelling of every number it does not touch. Studio wrote `id: 01` back as `id: 1`, and `1e3` as `1e+3`, on any edit to the block.
- **Breaking type change.** `meta.version` is a string (it was a string or a number), so the cover prints `1.0` as written. `parseBlockBody` also returns `sourceAt`, a lookup of how the body spelled a scalar; `normalizeBlockData` and `canonicalTerseItem` take it as an optional last argument.

**Core**

- `sync sql`: a column named `key`, `index`, `period`, `like`, or `check` is a column; `text[]` keeps its brackets; a foreign key between two schemas names the right entity.
- `sync openapi`: accepts `$ref` parameters and OpenAPI 3.1 type lists, and quotes a property name such as `@type`.
- `sync csv`: a cell such as `1.10`, `2.0`, or an id past 2^53 stays text.
- An `okr` key result `· 1%` is 1%, not 100%. A label such as `"A" or "B"` keeps its quotes.
- `moveSegment` puts a block where the caller asked when the block sits between two paragraphs. `deleteYamlPath` on a missing path returns the body unchanged. The edit ops drop a leading byte order mark.
