# From the request to the outline — logic and position

Part of the **chiltepin** skill (the hub is `SKILL.md`, one folder up). Use
this in step 2 (PLAN) of the loop. An outline has two sources only: what
the request asks for, and the fact inventory of step 1. No kind of document
has a fixed outline. "ADR", "runbook", and "design doc" each name a reader
and a use. None of them names a list of sections. This file holds no
outline to copy.

## What the request fixes, and what you decide

| The request fixes | You decide |
|---|---|
| The scope: what is in, and what is out | Which block draws each fact |
| The sections it names, in its order, under its words | The order, when it names none |
| The names: the user's nouns, verbatim | Which fact leads |
| The format and size: "one diagram", "quick notes", "a deck" | What to cut |
| The conclusion: their decision, their numbers | How the doc ends |

- A request for one diagram gets one diagram: a `meta` block with a `title`
  and a one-line `subtitle`, then the block with its own `title`. Write no
  `##` heading, no prose, and no second block. Without `meta` the page has
  no title.
- When the request lists sections, keep each one, in that order, under the
  request's own words. Put the claim after the name, never in its place:
  `## What we do NOT retry: a 4xx other than 408 or 429`.
- Never add a section because documents of this kind usually have one.
  "Context", "Background", "Overview", "Goals", "Non-goals",
  "Consequences", and "Summary" are slots, not reader questions. Write a
  section only when a question below needs it, and give it a claim heading.
- Never change the user's conclusion. When the facts argue against it, say
  so in one sentence beside the fact, and put the conflict in the last
  section as an open question with an owner.

## Build the outline in five moves

1. **Write the answer in one sentence.** It becomes the opening. If you
   cannot write it, the inventory lacks a fact: ask for it (`intake.md`).
2. **List the questions this reader asks after that sentence**, in the
   order they ask them, in their words. One diagram has one question. A
   full doc usually has three to seven.
3. **Attach the facts of the inventory to each question.** A question with
   no fact is an open question with an owner, or you ask for the fact. A
   fact with no question is cut, or it shows that a question is missing.
4. **Order the questions** with the logic rules below.
5. **Give each question one section**: a claim heading, one main block
   (the table in `SKILL.md`), and the prose that carries the why. Place
   each part with the position rules below.

## Logic — the order of the sections

The order that the request gives wins. When it gives none, apply these
rules from the top.

1. **Answer, proof, detail, next.** The answer opens the doc. The evidence
   follows it. Detail comes after the reader believes the answer. The next
   step ends the doc.
2. **Whole before part.** Show the whole mechanism once, loops intact,
   before any zoom into one step.
3. **Define before use.** A section uses only the names that an earlier
   section or diagram introduced. If section 4 needs a term from section
   6, move the term or swap the sections.
4. **Normal path before failure path.** Present state before proposed
   state. Problem before fix. Cause before effect.
5. **Time order only when time is the story**: an incident, a rollout, a
   migration. A design is not a history of how the team found it.
6. **Task order in a how-to**: the trigger, the check, the action, the
   proof that it worked, the undo, the escalation.
7. **Evidence next to its claim.** The number that proves a heading sits in
   that section, not in a later table.
8. **Group by question.** Never group by block type ("Diagrams",
   "Tables"), by source ("From the thread"), or by team.

Then test the order three ways:

- Read the headings alone. They must make the argument.
- Remove each section in turn. If no later section breaks and the reader
  loses no answer, cut that section.
- Ask whether the outline fits a different request. If it does, it came
  from a kind of document and not from these facts. Build it again.

## Position — where each thing sits

**On the page.**

- The order at the top is `meta`, the two opening sentences, then the
  first block. Put nothing else above the first block.
- The first block shows the whole mechanism. The reader sees it without a
  scroll past background.
- A section runs in one order: the claim heading, at most two sentences
  that the reader needs to read the figure, the block, then the prose that
  gives the why, the tradeoff, and the consequence.
- Keep the explanation of a figure beside it. A paragraph about figure 2
  never sits under figure 3.
- A warning sits before the step that it guards. A prerequisite sits
  before the procedure.
- Lookup material (a glossary, a full field table, error codes) sits after
  the argument and before the last section. When it is longer than the
  argument, move it to its own doc and link it.
- The decision or the next step is the last section.
- Two dense diagrams never sit back to back. Past four blocks, put a light
  element between two dense ones: a short prose turn, one `callout`, or
  `stats`.
- No block repeats a fact that another block draws.

**Inside a block.** The renderer owns the layout, and it reads the order
you write. Order is the one position you set.

| Block | Write in this order |
|---|---|
| `flow` · `block` · `dfd` · `state` | Nodes in the order the reader follows them: the trigger first, the result last. A branch node follows the node it leaves. Edges in path order. |
| `sequence` | Actors by first use, with the caller first, so most arrows run left to right. Messages in time order. |
| `swimlane` | Lanes in the order work passes through them. Steps in time order. |
| `table` · `statustable` · `risk` · `audit` | Rows by the reader's sort key: worst first, or the order of the procedure, or time. Alphabetical only when the reader looks a row up by name. The column that answers sits next to the name column. |
| `options` · `scorecard` · `harvey` | The chosen option first, then the others by how close they came. |
| `steps` · `timeline` · `rollout` · `changelog` | Execution or time order. Never importance. |
| `chart` · `treemap` · `percentiles` | Time runs left to right. Categories with no natural order sort by value. |
| `stats` · `drivers` · `takeaways` | The item that the heading names comes first. |
| `erd` | The entity that the doc is about first, then the entities it owns, then the ones it points to. |

Never set `col` and `row` to repair an order problem: fix the order
(`kit.md`). When the drawing still does not fit, use the fit table in
`kit.md`.

## Make it better than the request

The request is the source. A copy of the request in block form is not the
goal. Improve it in these ways, and in no others.

| Do | Never |
|---|---|
| Lead with the answer, even when the request leads with background. | Change the conclusion, or soften it. |
| Put the facts in a logical order, even when the request gives them in the order someone remembered them. | Move or rename a section that the request names. |
| Pick the block that fits the shape of the facts: steps with owners are a `swimlane`, not a list. | Pick a block to make the page look rich. |
| Join facts that the request scatters: the limit and what happens at the limit go in one sentence. | Invent the fact that would join them. |
| Name the gap: a limit with no consequence, a number with no unit or source, a failure with no path, a task with no owner. | Fill the gap with a likely value and leave it unmarked. |
| Cut what no reader question needs, and say what you cut in the hand-off. | Cut diagram data: names, messages, labels, values. |
| Add a section for a question that the facts raise and the request missed. Say so in the hand-off. | Add a section that a kind of document "should" have. |

Each gap becomes one of three things: a question to the user before you
write (`intake.md`), a value marked "(assumed)" once, or an open question
with an owner in the last section.

Three rules keep the improvement honest:

- The doc never mentions where it came from: "the request", "the thread",
  "the notes", "the ticket". The reader never saw them. Say what you added
  and what you cut in the hand-off, never in the doc.
- A mark such as "(assumed)" goes in the block's `note` or in the sentence
  beside the block. Never put it in a node name, an arrow label, or a
  heading: a diagram label states a fact about the system.
- A number in the opening or in a heading equals the number in the block
  under it. Count again before you hand off: "six calls" over a table of
  four is the fault a reader finds first.

## How the doc ends

The ending follows from what the reader does next. It does not follow from
the kind of document.

| The reader next… | End on | Block |
|---|---|---|
| decides | the open decision, the options still live, and who decides by when | `statustable` or `table` (question, what we know, who decides, by when), or `options` with no `tone: chosen` |
| builds or changes the system | the follow-up work, with an owner for each item | `statustable` |
| acts under pressure | the proof that it worked, the undo, then who to call | `steps`, then one sentence |
| looks facts up | the rule they must plan for: versions, limits, deprecation | one sentence, or a `callout` |
| learns the system | the first change to make, and who reviews it | `steps` or one sentence |
| watches a risk | the number that reopens the question, its current value, and who watches it | `statustable` or `stats` |

Never end on a summary, on caveats, or on a list of assumptions. When
nothing is open, end on the last fact the reader needs and stop.

Open decisions go in a table, where every owner is on the page. A `faq`
hides each answer until the reader opens it: keep it for lookup questions,
and never end a doc on one.

## Reader questions by moment

Use these lists to check that you missed no question. Do not use them as
an outline. Keep a question only when the inventory holds its facts, and
order the kept ones with the logic rules.

| The reader | Questions they tend to ask |
|---|---|
| decides between options | What forces a choice now? · Which options are real? · What does the choice cost? · What reopens it? |
| is on call | What fired? · What is wrong? · What do I run? · Did it work? · How do I undo it? · Who do I call? |
| changes the system | What are the parts and boundaries? · What calls what on the main path? · Where does it break, and at what number? · Who owns each part? |
| integrates with it | What can I call? · What does a call carry? · What do errors look like? · What changes between versions? |
| reviews an incident | What happened, when? · Why did it break? · What did it cost? · What stops a repeat? |
| plans the work | What ships when? · What does "done" mean? · What blocks what? · What is at risk? |
| runs an AI system | What runs, in what order? · Which step is a model, a tool, a check, or a person? · Where does it branch, retry, or stop? · What can it never do alone? |
| joins the team | Who do I ask? · Which path do I touch first? · What do the words mean? |

## Two requests, one label, two outlines

Both requests below say "decision record". Their facts differ, so their
outlines differ.

**Request A** gives three sync options with verdicts, four metrics measured
before and after the rollout, and two budgets with an owner. The reader is
an engineer a year later, who asks whether a feature can build on the
choice.

- The opening states the choice and the measured number that forced it.
- "Locking blocks the editor; a second server costs an on-call rota" →
  `options`: three real candidates, the chosen one first.
- "Overwrites fell to zero; load p95 rose and stays under 500 ms" →
  `benchmark`: the measurements exist, so the proof is a measurement.
- "Two numbers reopen this decision" → `statustable`: each budget, its
  value today, its owner. The doc ends here.

**Request B** gives one option that the team already runs, one that a vendor
proposes, no measurements, and a contract date in six weeks. The reader is
a director who decides this month.

- The opening says it is a proposal, and gives the date that forces it.
- "The contract renews on 14 March; after it we pay for two years" →
  `timeline`: the dates are the forcing fact.
- "The vendor path saves two engineers and adds one outage we cannot fix"
  → `proscons`: one option's tension, both ways.
- "Three numbers we need before 1 March" → `statustable`: each open
  question, what we know, and who answers it. The doc ends here.

Request B has no `options` block: two candidates with no verdicts are a
sentence. It has no `benchmark`: nobody measured anything. A doc that gave
both requests "Context, Options, Decision, Consequences" would answer
neither reader.
