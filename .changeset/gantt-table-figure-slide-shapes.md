---
'chiltepin-core': minor
'chiltepin-render': minor
'chiltepin': minor
'chiltepin-studio': minor
---

Three slide shapes on existing blocks.

`gantt` draws a consulting schedule. A row `{ label, group: true }` heads a workstream. A `legend` declares bar categories and a task names one with `cat`, with the exhibit's words (`hue`, `style: tint | bar | outline | dashed | dark`). `bands` shade a period range across every row (a freeze), `milestones` flag a date with a line and a label, `now` draws today's line and pill, and a task `note` sits after its bar. Band labels, flags, and the pill sit in lanes under the period heads, so they never print over each other. The label gutter now widens (up to its cap) to keep every task label on one line, so one long label no longer makes every row taller; otherwise a gantt without the new fields draws as before.

`table`: `highlight` on a column now paints a tinted band down the whole column, with its head in the label colour (new token `--label-tint`), instead of the accent. A highlighted cell keeps the accent and now shows inside a highlighted column.

`figure`: `callouts` put numbered badges on the image, at `x` and `y` in percent, and a key beside the image explains each number (`key: below` puts it under). On a narrow card the key moves under the image; on a slide the figure takes the stage width.

`check` refuses a group row with a bar, a `cat` with no legend entry, a `cat` on a `done` or `milestone` task, a band, flag, or `now` past the last period, a callout off the image, and `key` without callouts. `W_DENSE_BLOCK` warns past eight callouts. The skill documents the three shapes (`layouts.md` patterns 11, 14, and a new 18).
