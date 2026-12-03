```meta
title: An assistant for order operations
subtitle: One shared assistant core serves four operations teams; code checks every number, and a person approves every change.
tag: Exhibit gallery
status: example
```

This deck shows ten compositions, each built from the same `exhibit`
primitives. Panels sit on a grid and hold cards, a matrix, phase columns,
chips, or another block, joined by arrows and brackets. Every product, team,
and number in it is invented.

## Late orders cost the operations teams a day a week, and most of that time goes to finding the cause

```exhibit
cols: [4, 7]
panels:
  - tone: dark
    kicker: The problem
    title: Planners spend 6.5 hours a week on each late order
    text: "Four tools hold the facts. A planner reads all four before a fix, and repeats the work for the report."
    chips: [Four tools, Two hand-offs, One report]
  - eyebrow: Hours per late order, by step
    block:
      type: chart
      kind: bar
      unit: h
      labels: [Find the cause, Check stock, Draft the fix, Write the report]
      series:
        - { label: Hours, values: [3.1, 1.2, 0.9, 1.3] }
takeaway: Finding the cause is half the time, so the assistant starts there.
source: "Invented figures for this example."
```

## Today each team builds its own stack; with a shared core, a team adds only its own skills

```exhibit
cols: [5, auto, 5]
legend:
  - { id: own, label: Built by each team, hue: amber }
  - { id: core, label: Built once and shared, hue: violet }
  - { id: slot, label: A team plugs in here, style: dashed }
panels:
  - eyebrow: Today
    corner: Layer
    head: [Orders, Returns, Stock]
    rows:
      - { label: Skills, cells: [{ title: Late orders, cat: own }, { title: Refunds, cat: own }, { title: Slots, cat: own }] }
      - { label: Guards, cells: [{ title: Own guards, cat: own }, { title: Own guards, cat: own }, { title: None yet, tone: dashed }] }
      - { label: Model access, cells: [{ title: Own keys, cat: own }, { title: Own keys, cat: own }, { title: Own keys, cat: own }] }
  - arrow: right
  - eyebrow: With the shared core
    corner: Layer
    head: [Orders, Returns, Stock]
    rows:
      - { label: Skills, cells: [{ title: Late orders, cat: own }, { title: Refunds, cat: own }, { title: Slots, cat: own }] }
      - { label: Guards, cells: [{ title: "Input · output · cost", cat: core, w: 2 }, { title: + Own rules, cat: slot }] }
      - { label: Model access, cells: [{ title: "One gateway · two tiers · traces", cat: core, w: 3 }] }
takeaway: Three guard sets and three key stores become one of each; the skills stay with the teams.
```

## Every request passes three guards, and the assistant never writes to the order system

```exhibit
cols: [8, 3]
legend:
  - { id: model, label: A model reasons, hue: violet, style: outline, mark: ai }
  - { id: code, label: Code decides }
  - { id: store, label: What the assistant may read, hue: amber }
panels:
  - tone: dashed
    eyebrow: The assistant core
    h: 2
    cols: 3
    panels:
      - { w: full, tone: bar, kicker: Input guard, text: "Personal data, prompt injection, role and site" }
      - eyebrow: Memory
        cards:
          - { title: Skill list, body: The steps and the tools each skill may use, cat: store }
          - { title: Context, body: "Page, role, site, and history", cat: store }
      - eyebrow: Planner
        cards:
          - { kicker: Reasoning tier, title: Planner, body: "Reads the request, picks a skill, splits the work", cat: model }
      - eyebrow: Helpers
        cards:
          - { kicker: Fast tier, title: Readers, body: Up to four reads in parallel, cat: model }
          - { kicker: Fast tier, title: Checkers, body: "Rule check, second opinion", cat: model }
      - { w: full, tone: bar, kicker: Tool guard, text: "Allowed tools only, site lock, budget, no write path" }
      - { w: full, tone: plain, kicker: "Tools and engines · code", text: Typed reads over the order API; engines compute every number and draft every change. }
      - { w: full, tone: bar, kicker: Answer guard, text: "Each number traces to a tool result, or the answer is blocked" }
  - eyebrow: How to read it
    cards:
      - { title: Model part, body: The only part that can vary between runs, cat: model }
      - { title: Guard, body: Code; the same verdict every time, cat: code }
      - { title: Memory, body: What the planner may load, cat: store }
  - tone: dark
    kicker: Outside the assistant
    title: A person approves
    text: The planner reviews each draft and saves it in the order system.
takeaway: The model proposes; guards and engines bound it; only a person changes an order.
```

## Work runs in four phases, and code checks every step a model takes

```exhibit
cols: [3, auto, 4, 3, 3]
legend:
  - { id: model, label: A model reasons, hue: violet, style: outline, mark: ai }
  - { id: code, label: Code decides }
  - { id: person, label: A person decides, hue: rose }
panels:
  - columns:
      - title: 1 · Plan
        cards:
          - { kicker: Person, title: Planner asks, body: "Why is order 4471 late?", cat: person }
          - { kicker: Guard, title: Input guard, body: "Role, site, personal data", cat: code }
          - { kicker: Reasoning tier, title: Planner, body: "Picks a skill, splits the work", cat: model }
  - { tone: bar, upright: true, kicker: Tool guards, text: "allowlist · site lock · budget" }
  - columns:
      - title: 2 · Act in parallel
        cards:
          - { kicker: Fast tier, title: Read the order, cat: model }
          - { kicker: Fast tier, title: Read the stock, cat: model }
          - { kicker: Engine, title: Compute the delay, body: Same input gives the same answer, cat: code }
  - columns:
      - title: 3 · Check
        cards:
          - { kicker: Fast tier, title: Critic, body: Reviews the whole run, cat: model }
          - { kicker: Code, title: Rule check, body: Each site rule, cat: code }
  - columns:
      - title: 4 · Answer and approve
        cards:
          - { kicker: Reasoning tier, title: Writer, body: Writes the answer from tool results, cat: model }
          - { kicker: Code, title: Answer guard, body: Every number traced, cat: code }
          - { kicker: Person, title: Planner saves, body: After review, tone: dark }
```

## Six things a planner can ask, each with a checked output

```exhibit
legend:
  - { id: ai, label: What the assistant does, hue: violet }
  - { id: team, label: Teams that use it, hue: green }
panels:
  - layout: grid
    cols: 3
    cards:
      - { icon: search, title: Questions, quote: ["Why is order 4471 late?"], output: { title: An explanation with the delay chart }, chips: [{ text: Searches and explains, cat: ai, icon: sparkle }, { text: "OD · RT", cat: team }] }
      - { icon: refresh, title: What-if, quote: ["What if supplier B slips two days?"], output: { title: "Before and after, side by side" }, chips: [{ text: Drafts a scenario, cat: ai, icon: sparkle }, { text: OD, cat: team }] }
      - { icon: check, title: Staged fixes, quote: ["Move these orders to the Tuesday slot."], output: { title: "A change set, waiting for review" }, chips: [{ text: Stages the change, cat: ai, icon: sparkle }, { text: "OD · WH", cat: team }] }
      - { icon: doc, title: Reports, quote: ["Build this week's late-order report."], output: { title: A report with a sheet export }, chips: [{ text: Builds the report, cat: ai, icon: sparkle }, { text: All, cat: team }] }
      - { icon: clock, title: Alerts, quote: ["Tell me when a dock passes 90%."], output: { title: A scheduled check and a notice }, chips: [{ text: Schedules the job, cat: ai, icon: sparkle }, { text: WH, cat: team }] }
      - { icon: shield, title: Audits, quote: ["Is this return ready to refund?"], output: { title: Scored findings with fixes }, chips: [{ text: Scores and suggests, cat: ai, icon: sparkle }, { text: RT, cat: team }] }
source: "OD = Order desk, RT = Returns, WH = Warehouse."
```

## Two people build the core; one champion per team builds that team's skills

```exhibit
cols: [3, 1]
panels:
  - eyebrow: Where the effort goes
    block:
      type: treemap
      unit: "%"
      items:
        - { label: Core and agents, value: 30, desc: "Planner, helpers, context" }
        - { label: Guards, value: 20, desc: "Input, tools, answers" }
        - { label: Connectors, value: 18, desc: "Order API, stock, files" }
        - { label: Evals, value: 14, desc: Per-skill sets and gates }
        - { label: Panels and widgets, value: 12 }
        - { label: Jobs, value: 6 }
    note: "**Tooling takes the setup work:** test cases, prompt drafts, and boilerplate."
  - eyebrow: Who does it
    block:
      type: team
      members:
        - { name: Core lead, role: Backend, focus: "Planner, guards, evals" }
        - { name: Core engineer, role: Full stack, focus: "Panels, widgets, connectors" }
        - { name: Order desk champion, role: Team engineer, focus: The order desk skills }
        - { name: Returns champion, role: Team engineer, focus: The returns skills }
takeaway: "Ways of working: one backlog, a weekly champions sync, and a core review of every skill."
```

## One request, four steps: each step leaves an output a person can check

```exhibit
legend:
  - { id: model, label: A model reasons, hue: violet, style: outline, mark: ai }
  - { id: code, label: Code decides }
  - { id: person, label: A person decides, hue: rose }
panels:
  - w: full
    tone: dark
    kicker: "Request · staged fix"
    title: "“Move the late orders for dock 3 to Tuesday, and keep the priority orders where they are.”"
  - w: full
    eyebrow: What each step produces
    layout: chain
    cards:
      - { kicker: Planner, title: Picks a skill, badge: 1, cat: model, output: { title: Plan, body: "Re-slot orders · 3 tools" } }
      - { kicker: Engine, title: Computes the move, badge: 2, cat: code, output: { title: Draft change, body: "12 orders move · 2 kept" } }
      - { kicker: Checks, title: Critic and guards, badge: 3, cat: code, output: { title: Verified, body: "0 conflicts · numbers traced" } }
      - { kicker: Person, title: Planner, badge: 4, cat: person, output: { title: Decision, body: Saved after review } }
  - w: full
    tone: plain
    kicker: Result
    text: "**Twelve orders move to Tuesday; dock 3 drops from 96% to 81%.** Nothing changes until the planner saves."
```

## The core lands in four steps, and the first two give every team what it needs to start

```exhibit
legend:
  - { id: core, label: Shared core, hue: violet }
  - { id: team, label: Team work, hue: green }
panels:
  - corner: Piece
    head: [{ text: "S1–S2 · Foundation", sub: Weeks 1–4 }, { text: "S3 · Extend", sub: Weeks 5–6 }, { text: "S4–S5 · Scale", sub: Weeks 7–10 }, { text: "S6 · Harden", sub: Weeks 11–12 }]
    rows:
      - { label: Model access, cells: [{ title: "Gateway, two tiers", cat: core }, Tier per skill, Fallback model, Swap tested on evals] }
      - { label: Guards, cells: [{ title: "Input, tool, answer", cat: core }, Change review in the UI, Undo and audit trail, Fixes from red-team findings] }
      - { label: Memory, cells: [{ title: Session context, cat: core }, User context, Long-term memory, "—"] }
      - { label: Connectors, cells: [{ title: "Order API, read only", cat: core }, "Files, HTTP", { title: Team data sources, cat: team }, Connector template] }
      - { label: Evals, cells: [{ title: Eval runner, cat: core }, Release gates, Red-team set, Regression on model change] }
  - w: full
    tone: bar
    kicker: Review gate
    text: "Each team presents its skill pack in week 4; a new skill or a model change returns for review before release."
takeaway: S1–S2 give the teams the gateway, guards and evals they build on from week 5.
```

## Three things could slow delivery, and each one has a plan

```exhibit
tag: Draft · for review
panels:
  - layout: row
    cards:
      - kicker: "Gate · blocks launch"
        title: Review per skill pack
        tone: dark
        sections:
          - { label: What it means, text: "No skill reaches users before its review passes, and a change returns for a second review." }
          - { label: How we handle it, text: "Packs reuse the shared guard evidence, so a team writes only what its skill adds." }
      - kicker: "Constraint · limits quality"
        title: Two model tiers today
        tone: dark
        sections:
          - { label: What it means, text: "Multi-step planning may need a stronger model than the reasoning tier gives." }
          - { label: How we handle it, text: "Ask for a stronger tier with per-skill eval results; route only the planner to it." }
      - kicker: "Risk · cost"
        title: A provider change
        tone: dark
        sections:
          - { label: What it means, text: "A new provider means a new review, a full eval run, and a model choice per skill." }
          - { label: How we handle it, text: "The gateway keeps the change in one layer; evals and gates decide each switch." }
takeaway: Code keeps the numbers the same on any model; only the reasoning changes, so evals decide each switch.
```

## Next steps

```exhibit
panels:
  - labels: pill
    corner: When
    head: [Action, Owner]
    rows:
      - { label: Week 1, cells: [Start the gateway and the input guard, Core lead] }
      - { label: Week 2, cells: [Map each team's risks to the shared guards, Champions] }
      - { label: Week 3, cells: [Size the request for a stronger model tier, Core lead] }
      - { label: Week 4, tone: dark, cells: [Present each skill pack at the review gate, Each team] }
      - { label: Week 5, cells: [Teams start their skills on the core, Team leads] }
```
