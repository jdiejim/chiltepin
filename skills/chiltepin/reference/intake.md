# Intake — what to ask before writing

Part of the **chiltepin** skill (the hub is `SKILL.md`, one folder up). Use
this in step 1 (GROUND) of the loop, for every new document.

## The reader first

Every inventory starts with three facts: who reads the doc, at what moment,
and what they decide or do next. The reader sets the first block.

| Reader | Their moment | Lead with |
|---|---|---|
| Executive or sponsor | a decision meeting | the answer, its cost, and the risk |
| On-call engineer | an alert at 3 am | symptom → action, then the escalation |
| Engineer who changes the system | a design review or a first change | the mechanism, then where it breaks |
| Integrator | writing the client code | the endpoint, the payload, the error codes |
| New joiner | week one | who to ask, the one path they will touch, the words |

When the request names no reader, pick the one whose next action the
request implies, and say so in one clause of the opening.

## Limits

For each limit the request names (80 ms, 3 repairs, 15 min, $400), find
two facts: what happens when it is hit, and who chose it. Draw the first as
an edge or a step. State the second in the sentence. When the request does
not say, the limit is an open question with an owner: put it in the closing
`statustable` or `table`, not in a caveat.

## The ask-back protocol

1. **List the questions the doc must answer** (step 2 of the loop;
   `outline.md`). The request sets them. A label such as "ADR" or
   "runbook" names a reader, never a checklist to complete.
2. **Diff the table below against the request and the files.** Note which
   facts the user or the files already give. Never ask for something you
   have.
3. **Ask everything at once.** Ask for every missing **critical** fact in
   ONE message of 2–6 pointed questions. Never ask one question per turn.
   Add a nice-to-have only when its answer changes the outline.
4. **If the user is unavailable** (or the gaps are minor), proceed. Mark
   each invented value once, where the reader acts on it: in the block's
   `note`, or one inline "(assumed)". When most specifics are invented, say
   so once in the opening and set `meta.status: example`. Each missing fact
   the reader needs becomes an open question with an owner in the last
   section. Never collect caveats in a closing list, and never open with an
   assumptions `callout`.
5. **Leave out what you cannot ground.** A block with no fact behind it —
   an invented transcript, prompt, metric, or owner — is slop. Drop the
   block, or ask for the fact.

Raw tabular data? Ask for the export, never a screenshot, and import it
with `chiltepin sync csv <file>`.

## The facts each question needs

Find the questions your outline has. A **critical** fact is one the section
is wrong without: ask for it. A nice-to-have improves the section, and you
can mark it "(assumed)". Skip every row whose question the request does
not raise.

| The doc must answer… | Critical | Nice to have |
|---|---|---|
| What calls what, on which path? | the components, one line each · the one path that matters | owners per component · where it runs |
| How big, how fast, how much? | the scale numbers (users, writes, reads, data size) · the latency and consistency targets | the measurement source and window · the budget |
| Which option, and why? | the options really considered · the constraint that picked the winner · the status: proposed, accepted, or superseded | consequences seen since it shipped |
| What do I run when it breaks? | the trigger: the alert or symptom · the exact commands, verbatim · the step that proves it worked | access needed first · the rollback · who to page |
| What does the API carry? | the routes and methods in scope · the auth model: scheme, token, scopes per route | real payloads · error codes · rate limits · versions |
| How does the AI system run? | the models, and where each runs in the loop · each tool and what it does · the stop conditions and what bounds the loop | the memory strategy · one real transcript · the eval bar · the guards and human gates |
| What happened? | the timeline with times: detection, mitigation, resolution · the impact: who, how badly, how long · the root cause | actions with owners and dates |
| What is the plan? | the horizon · each milestone and what "done" means · the status of each | owners per workstream · dependencies |
| What shape is the data? | the entities and their relations, with cardinality · which records have a lifecycle, and its states | volumes and growth · retention |
| Which tokens, how do we use them? | the token source: real colour values, type sizes, spacing · the components, each with a status | usage rules · how a new component gets in |
| What should the room decide? (slides) | the audience · the time slot · the decision sought | the three numbers that matter · the depth of the backup |

No row fits → ask the four generic questions: the reader and their
moment, the job of the doc, the scope, and the form.

## Reviewing an existing doc

When asked to review (not write) a doc, run `chiltepin review <file>`, then
walk step 6 of the loop in `SKILL.md` as the reader. Report findings worst
first, and quote each diagnostic and each `review` line verbatim. Also flag:

- Two blocks that draw the same boxes, or three tables in a row where one
  wants to be a `matrix`, `list`, or diagram.
- A block with fewer than ~3 rows or nodes: fold it into prose.
- Stale counts, versions, dates, and statuses (`timeline`, `statustable`,
  `inventory`), even when you cannot verify the correction.

Fix only what you were asked to fix.
