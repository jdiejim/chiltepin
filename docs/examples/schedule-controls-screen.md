```meta
title: A schedule, a controls table, and an annotated screen
subtitle: Three slide shapes a planning deck uses often, each drawn by an existing block.
tag: Slide shapes
status: example
```

This deck shows three shapes. A `gantt` draws workstreams with a freeze,
a milestone flag, and today's date. A `table` puts the column the argument
rests on in a tinted band. A `figure` puts numbered callouts on a
screenshot and explains each number beside it. The project, the sites, and
the dates are invented.

## The shared returns service takes five weeks, so the first site goes live on March 9

```gantt
periods: [Feb 2, Feb 9, Feb 16, Feb 23, Mar 2, Mar 9, Mar 16, Mar 23, Mar 30, Apr 6, Apr 13, Apr 20, Apr 27]
now: 1.5
legend:
  - { id: core, label: Shared service }
  - { id: local, label: Site-specific rules, style: dashed }
  - { id: live, label: Site cutover, hue: teal }
  - { id: gate, label: Ops review, style: dark }
bands:
  - { start: 8, span: 1, label: Freeze }
milestones:
  - { at: 5, label: "Mar 9 · North site goes live" }
tasks:
  - { label: "1 · Shared returns service", group: true }
  - { label: Design review, start: 1, span: 1, cat: gate }
  - { label: Intake and grading, start: 1, span: 2, kind: active, note: "Label scan, grading rules, refund trigger" }
  - { label: Restock and refund, start: 3, span: 2, cat: core, note: "Stock update, refund call, audit log" }
  - { label: Load and failure tests, start: 2, span: 7, cat: core }
  - { label: "2 · North and South sites", group: true }
  - { label: North site rules, start: 5, span: 3, cat: local }
  - { label: South site rules, start: 6, span: 3, cat: local }
  - { label: North cutover, start: 5, span: 2, cat: live }
  - { label: South cutover, start: 9, span: 2, cat: live }
  - { label: "3 · West site, after the freeze", group: true }
  - { label: West site rules, start: 9, span: 2, cat: local }
  - { label: West cutover, start: 11, span: 2, cat: live }
```

## Each way a refund can go wrong has a check that runs before the money moves

```table
columns:
  - Failure
  - Where it starts
  - { label: Check before payout, highlight: true }
  - Owner
rows:
  - [Refund paid twice, A client retries the request, Every refund call carries an idempotency key, Refund service]
  - [Item never comes back, A label is printed but the parcel is not scanned, The refund waits for the warehouse scan, Intake team]
  - [Wrong amount, A partial return from a mixed order, The amount is computed again from the order lines, Refund service]
  - [Damaged item graded as new, A rushed grading step, Grade A needs a photo, Grading team]
  - [Abuse from one account, Many returns in a short time, The account flag sends the case to a person, Ops review]
```

## One Markdown file draws the whole page: its status, its claim, and a diagram with numbered steps

```figure
src: ../../assets/examples/document-cover.png
alt: A rendered Chiltepin page with a cover, a section heading, and an architecture diagram with numbered steps
callouts:
  - { x: 96, y: 1.5, title: Status tag, body: From the meta block. It marks a draft or an example. }
  - { x: 2.5, y: 8.3, title: Title and subtitle, body: The cover reads both from meta. }
  - { x: 26, y: 36.6, title: Section eyebrow, body: Numbered in order from the headings. }
  - { x: 95, y: 48.8, title: The diagram, body: The renderer draws it from a few lines of YAML. }
  - { x: 4.5, y: 90.6, title: Steps and legend, body: Made from the arrows and the node kinds in use. }
```
