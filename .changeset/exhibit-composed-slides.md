---
'chiltepin-core': minor
'chiltepin-render': minor
'chiltepin': minor
'chiltepin-studio': minor
---

New block: `exhibit`, a composed slide. It puts panels on a grid, and each panel holds one primitive: cards in a stack, row, grid, or chain; a matrix of `rows` with spanning heads and side notes; phase `columns`; a `hub`; `text`; a `list`; a nested sub-grid of `panels`; or any other block, drawn by its own renderer. Arrow panels and bracket rails join the panels. A `legend` declares the categories that cards name with `cat`, so every colour on the board has its words. `tag`, `takeaway`, and `source` add the status tag, the so-what bar, and the footnote. The exhibit renders as HTML. On a narrow screen it stacks to one column. In a deck it keeps its composition: the fitter tries a few layout widths and keeps the one that fills the stage, and the tag moves to the slide header.

The skin gets the navy emphasis panel (`--emph`, `--on-emph`, `--on-emph-soft`), the small-caps panel label (`--label`), and a system serif (`--font-serif`) for slide action titles. Slide titles now scale with the slide.

`check` validates an exhibit's panels: one content per panel, each `cat` names a legend entry, spans stay in the grid, and a nested block passes its own schema. New lints: `W_LAYOUT_REPEAT` warns when two exhibits in a row, or three in one doc, have the same composition. `W_ORPHAN_NODE` and `W_EMPTY_GROUP` cover an unused legend entry, an arrow with nothing on one side, a one-item bracket, and a grid wider than its panels.

`chart` validates its fields per `kind`. A kind given data in a field it does not read (a `kind: bar` with `items`) is an error that names the fields the kind reads. A kind with nothing to draw is also an error. Before, both cases rendered an empty chart and passed `check`.

A `pyramid` on a phone draws its levels as HTML bands at full text size. Before, its descriptions shrank to about 6 px.

The skill gets `reference/layouts.md`: the exhibit primitives, 17 patterns mapped to reader questions, and the rules for varying the composition from slide to slide. `SKILL.md` and `decks.md` route one-screen summaries and consulting slides to it. The showcase, `chiltepin demo`, and `docs/examples/exhibits.md` show exhibits.

Studio's left rail resizes and hides. Drag its right edge to set the width (180–420 px; a drag past the left edge hides it, a double-click resets it), or hide it to the icon strip with the sidebar button or ⌘\. Studio remembers the width and the hidden state.
