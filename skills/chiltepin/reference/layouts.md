# Exhibit layouts — composed slides, by reader question

Part of the **chiltepin** skill (the hub is `SKILL.md`, one folder up). Read
this for any deck, any slide, and any page that must say one thing on one
screen. Run `chiltepin block exhibit` for the fields.

An `exhibit` is one slide's body: panels on a grid. Each panel holds one
primitive, and the exhibit joins them with arrows and brackets. It carries
the furniture a consulting slide carries: a status `tag`, a `legend`, a
`takeaway` bar, and a `source` line. The `##` heading above it is the
action title. You choose the panels and their order; the renderer owns
every size, colour, and line.

## The primitives

| Panel content | Draws | Use it for |
|---|---|---|
| `cards` + `layout: stack` | one column of cards | a list of capabilities, apps, or parts |
| `cards` + `layout: grid` + `cols` | a card grid | 2×2 guarantees, a use-case grid |
| `cards` + `layout: row` | one row of cards | columns of constraints or options |
| `cards` + `layout: chain` | cards joined by arrows, each `output` under its card | one request, step by step |
| `rows` (+ `corner`, `head`, `side`) | a matrix: row labels, cells that span, side notes that span rows | layers × what they hold; pieces × sprints; dates × actions |
| `columns` | a head over a stack of cards, a checked `foot` | phases, sprints |
| `hub` | the shared core as a circle | hub and spoke |
| `text`, `list` | a sentence; a short list | a result, a principle list on a dark panel |
| `block` | any other block, drawn by its own renderer | a `chart`, `treemap`, `team`, `block`, `gantt` inside the slide |
| `panels` + `cols` | a nested sub-grid | a dashed system boundary with guard bars inside |
| `chips` | pills | the properties under a banner; "extend with" options |
| `arrow` | a connector in its own `auto` track | "this leads to that" between two panels |
| `bracket` (on a stack or rows) | a rail with a tick into each item and a stem to the neighbour | "all of these feed that one" |

The card atom carries `title`, `kicker`, `body`, `icon`, `num` (a large
"01"), `badge` (a circled step), `quote`, `output`, `sections`, and `chips`.
Panel tones: `bare` (the default), `plain`, `tint`, `dark` (the navy
banner), `dashed` (a boundary), `bar` (a thin strip; with `h: 2` or more it
stands upright). Card tones: `dark`, `dashed`, `ghost`, and `focus`.

## Colour, dash, and emphasis

- **Hue is category.** Declare each category once in `legend` (`id`,
  `label`, `hue`, `style`), then give a card `cat: <id>`. The legend draws a
  swatch for each entry, so every colour on the slide has its words.
  Pick two or three categories that the claim rests on: what the model
  decides against what code decides, what each team builds against what is
  shared. Never colour a card for looks.
- **Dashed means optional.** `tone: dashed` (or a category with
  `style: dashed`) marks a plug-in slot, a future channel, or a later step.
- **Dark is emphasis.** One dark panel or card per slide carries the point
  (the banner, the core, the current step). A row of dark heads is a header
  style, and is the one exception.
- **`focus` is the accent.** Give it to the one card the title claims, once.

## Patterns by reader question

Each pattern names its question, its shape in panel terms, and the trap.
Take the nouns from your fact inventory, never from this page.

### 1. Capabilities → guarantees — "What does it do, and why is it safe?"
```yaml
cols: [5, auto, 7]
panels:
  - { eyebrow: <what it does>, h: 2, cards: [<icon card ×4–6>], note: <the catch> }
  - { arrow: right, h: 2 }
  - { eyebrow: <why it is safe>, layout: grid, cols: 2, cards: [<numbered card ×4>] }
  - { tone: dark, kicker: <the system>, title: <the promise>, chips: [<3–4 properties>] }
```
Trap: guarantees that only restate the capabilities. Each numbered card is
a control the reader can check.

### 2. Hub and spoke — "What is shared, and what plugs into it?"
Three columns: a stack with `bracket: right`, a `hub`, a stack with
`bracket: left` and `align: end`. Put the "extend without changing the
core" chips in a fourth panel at `col: 2`. Mark the not-yet items
`tone: dashed`. Trap: a hub with one spoke. Use an arrow panel instead.

### 3. Layer matrix — "Who builds which layer?"
One panel of `rows`: each row is a layer (`label`, `sub`), its cells are
what the layer holds (`w: 3` for a shared strip), a dashed cell is where a
team plugs in its own part, and `side` notes span the rows each owner
covers (`h: 4`). Use `corner` and `head` for the column labels. Trap: a
`table` here. A table cannot span, tint by owner, or show the plug-in
slot.

### 4. What each team owns, and what the platform provides
A stack of category cards (one per team or app) → `arrow` → a 2×2 `grid`
of icon cards for what the platform ships. Trap: the same item on both
sides.

### 5. Use-case grid — "What can people do with it?"
`layout: grid`, `cols: 3`. Each card: `icon`, `title`, a two-line `quote`
of what a user asks, an `output`, and `chips` for who it serves. Spell out
abbreviations in `source`. Trap: six cards that say "AI helps". Each card
names its own output.

### 6. Guarded system — "How is it controlled?"
A `dashed` panel holds nested `panels`: a `bar` per guard, a row of three
panels for the parts inside (memory, the planner, the helpers), and
`arrow: down` panels between the rows. A side column holds a short "how to
read it" stack and one `dark` panel for what sits outside the system's
authority (the person who approves). Trap: a guard named but not placed.
Each bar sits where the request passes it.

### 7. Layers with plug-in slots — "Where can a team add a capability?"
Embed a `block` with `layers` (`block: { type: block, layers: [...] }`) in
a wide panel, and put a stack of `dashed` cards beside it (eyebrow
"plug in at any layer"). Edges stay in the `block`. Trap: more than about
twelve edges. Draw the path that matters, or use pattern 3.

### 8. Systems and principles — "What runs where, and on what rules?"
A wide panel with a `block` or `c4` of the boundaries, and a `dark` panel
of numbered principles (`cards` with `num`, or a `list`). Trap:
principles that do not trace to a boundary on the left.

### 9. Phase columns — "What happens in what order, and who decides?"
`columns` with one head per phase (`1 · Plan`, `2 · Act`); the cards carry
`cat` (model, code, person). A `bar` panel with `h: 2` or more stands
upright between phases for a control that spans them. A `legend` contrasts
the categories. Trap: more than five cards in one column.

### 10. One request, step by step — "What does one request do?"
A `dark` banner quoting the request (`w: full`), a `chain` with a `badge`
and an `output` per step, a `plain` panel with the result, and a `legend`
for who decides each step. Trap: steps with no output. If a step produces
nothing, merge it into the next one.

### 11. Where it shows up — "Where does the reader meet it?"
A `figure` with `callouts`: each callout puts a numbered badge on the
screenshot (`x`, `y` in percent of the image) and a line in the key beside
it, so the number on the screen and the number in the key come from one
item. Put it alone under the action title; the key sits beside the image
on a slide and under it on a phone. Read the image before you place a
badge, then check the render. Trap: a `dark` panel of `badge` cards beside a
plain `figure`. Nothing draws those numbers on the screen.

### 12. Process strip with coverage — "What is the process, and what does each step need?"
A `chain` of four phase cards (the current one `tone: dark`, a later one
`tone: dashed`), a `grid` of icon cards for what each pack covers, a
`dashed` panel for the separate request, and a `takeaway`. Trap: a strip
of nouns. Each phase card has a date or a decision.

### 13. Constraints and risks — "What could slow us, and how do we handle it?"
`layout: row` of `tone: dark` cards with a kicker (`Gate`, `Constraint`,
`Risk` and what it blocks) and two `sections` ("What it means", "How we
handle it"). Trap: a risk with no handling. That one goes in `risk`.

### 14. What lands when — roadmap matrix or sprint board
Pieces × sprints: `rows` with a `head` per sprint; cells hold what lands.
Per sprint: `columns` with `tone: dark` heads, card stacks, a `foot` for
the demo, and a `dashed` `bar` panel for a gate. A real time axis with
bars and milestones is a `gantt`; themes × quarters is a `roadmap`.

The consulting `gantt`: weekly `periods`, a `group: true` row per
workstream (`1 · Shared service`), a `legend` of two to four bar
categories (`style: dashed` for tailored or not-yet-agreed work, `dark` for
a review or a gate), `bands` for a freeze, one `milestone` for the date the
title names, and `now`. A `note` after a bar says what it delivers. Trap: a
milestone the title does not mention, or a category for every bar.

### 15. Next steps — "What happens next, and who owns it?"
`rows` with `labels: pill`: the date is the label, the cells are the
action and the owner, and the current row has `tone: dark`. This closes a
deck. Trap: an action with no owner.

### 16. One core, tailored per team — "How does each team reuse it?"
A `dark` core panel with a `list`, then a `rows` panel with
`bracket: left`: each row label is a category card (the team, its start,
its role), and the cells are its tailored items. A `ghost` cell says
"more later". Trap: identical cells in every row. Then the rows say
nothing.

### 17. Effort and team — "Where does the effort go, and who does it?"
A `treemap` block beside a `team` block, each in its own panel, with a
`note` for what tooling takes off the team. Trap: shares that do not sum
to the whole.

### 18. Concern and control — "What answers each concern?"
A `table`, not an exhibit: one row per concern, then where it arises, the
control, and the owner. Put `highlight: true` on the column the title
claims (the controls), and only that one. Trap: a highlighted column that
restates the row label. Each cell names a control the reader can check.

## Vary the composition

A deck reads as an argument when each slide answers its question with the
shape that question has. It reads as one slide repeated when every slide
is the same frame.

- **No two adjacent slides share a pattern.** `chiltepin check` warns
  (`W_LAYOUT_REPEAT`) when two exhibits in a row, or three in one doc,
  have the same panels in the same order.
- **Rotate the lens.** Move between structure (patterns 2, 3, 6, 7),
  sequence (9, 10, 12, 14), quantity (a `chart`, a `bignumber`, pattern
  17), decision (13, 18, an `options` block), and action (15).
- **Break the rhythm with a plain block.** A `bignumber`, a `chart`, or a
  `divider` slide between exhibits is a rest, and the reader feels the
  turn.
- **At most one table-shaped slide in four.** A grid of facts with a job
  (owners, plug-in slots, spans) is a `rows` exhibit. A grid of plain
  facts is a `table`.
- **Three to six items per panel, four panels at most** (connectors do
  not count). Past that, split the claim into two slides.
- **An exhibit with one panel is a block.** Use `list`, `drivers`,
  `options`, or the block itself.
- **Routed graphs stay graphs.** Edges between many nodes are a `block`
  or a `flow`. Embed one in a panel; never fake edges with arrow panels.

## Furniture

- The `##` heading is the claim, set in the serif on a slide. The exhibit
  `title` is only the page caption ("Fig. N · …"). Leave it out on a
  slide.
- `eyebrow` names the panel's job ("What makes it safe"), never its type.
- `takeaway` is the so-what in one sentence. It never repeats the title.
- `tag` marks a draft ("Non-exhaustive · internal draft"). In a deck it
  moves to the slide header's corner.
- `source` holds abbreviations, then the source of the numbers.
- On a page, an exhibit is a figure with prose around it. On a phone it
  stacks: panels become one column, arrows turn downward, and brackets
  drop away. Write nothing that needs the side-by-side order to make sense.
