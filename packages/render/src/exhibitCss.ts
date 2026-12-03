import { HUES } from './svg/hues.js';

/**
 * The `exhibit` skin (`DESIGN.md` › Exhibits): the board, its panels, the
 * card atom, the connectors, and the furniture. Role tokens only — the navy
 * emphasis panel is `--emph` with `--on-emph` text, the small-caps panel
 * labels are `--label`, and a card's hue comes from its category
 * (`.ex-h-<hue>` sets `--ex-hue` / `--ex-tint`, `.ex-cs-<style>` says how the
 * category draws).
 *
 * Under a narrow container (a phone, a gallery cell) the board becomes one
 * column: panels stack, arrows turn downward, chains, matrices and columns
 * stack, and the bracket rails give way to plain spacing.
 */
const hueVars = HUES.map(
  (h) => `.docskin .ex-h-${h}{--ex-hue:var(--hue-${h});--ex-tint:var(--hue-${h}-tint);}`,
).join('\n');

export const exhibitCss = `
/* ── exhibit: the board ─────────────────────────────────────────────────── */
.docskin .ex{container:ex / inline-size;margin:24px 0 36px;padding:16px 20px 14px;background:var(--paper-2);border:1px solid var(--rule);border-radius:8px;
  --ex-gx:18px;--ex-gy:14px;--ex-sg:8px;--ex-line:var(--rule-solid);font-family:var(--font-body);color:var(--ink);}
.docskin .ex-desc{font-size:13px;line-height:1.5;color:var(--muted);margin:0 0 10px;}
.docskin .ex-top{display:flex;justify-content:flex-end;margin:-4px -6px 8px 0;}
.docskin .ex-tag,.docskin .slide-tag{display:inline-block;font-family:var(--font-body);font-size:8.5px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;line-height:1.4;
  color:var(--muted);background:var(--paper);border:1px solid var(--rule-solid);border-radius:2px;padding:2px 8px;white-space:nowrap;}
.docskin .ex-grid,.docskin .ex-sub{display:grid;gap:var(--ex-gy) var(--ex-gx);align-items:stretch;}
.docskin .ex-sub{--ex-gx:14px;--ex-gy:10px;}
.docskin .ex-panel,.docskin .ex-arrow{grid-column:var(--ex-c,auto);grid-row:var(--ex-r,auto);min-width:0;}
.docskin .ex-panel{display:flex;flex-direction:column;gap:7px;}
.docskin .ex-eyebrow{font-size:10px;font-weight:650;letter-spacing:.13em;text-transform:uppercase;line-height:1.3;color:var(--label);}
.docskin .ex-box{flex:1 1 auto;display:flex;flex-direction:column;gap:10px;min-width:0;}
.docskin .ex-al-end>.ex-eyebrow,.docskin .ex-al-end .ex-card{text-align:right;}
.docskin .ex-al-center>.ex-eyebrow,.docskin .ex-al-center .ex-card,.docskin .ex-al-center>.ex-box{text-align:center;}

/* Panel tones: bare (no box), plain, tint, dark (the navy banner), dashed (a boundary), bar (a thin strip). */
.docskin .ex-pt-plain>.ex-box{background:var(--paper);border:1px solid var(--rule-table);border-radius:6px;padding:12px 16px;}
.docskin .ex-pt-tint>.ex-box{background:color-mix(in srgb,var(--ink) 5%,var(--paper-2));border-radius:6px;padding:12px 16px;}
.docskin .ex-pt-dark>.ex-box{justify-content:center;background:var(--emph);color:var(--on-emph);border-radius:6px;padding:14px 18px;}
.docskin .ex-pt-dashed>.ex-box{border:1px dashed var(--rule-solid);border-radius:8px;padding:12px 14px;}
.docskin .ex-pt-bar>.ex-box{flex-direction:row;flex-wrap:wrap;align-items:baseline;gap:3px 14px;background:var(--paper);border:1px solid var(--rule-solid);border-radius:4px;padding:7px 14px;}
.docskin .ex-pt-bar .ex-kicker{font-size:10.5px;color:var(--ink);}
.docskin .ex-pt-bar .ex-text{font-size:12px;color:var(--muted);}
.docskin .ex-bar-v>.ex-box{writing-mode:vertical-rl;transform:rotate(180deg);flex-wrap:nowrap;align-items:center;justify-content:center;background:var(--emph);border-color:var(--emph);color:var(--on-emph);padding:12px 7px;}
.docskin .ex-bar-v .ex-kicker{color:var(--on-emph);}
.docskin .ex-bar-v .ex-text{color:var(--on-emph-soft);}
.docskin .ex-phead{display:flex;gap:10px;align-items:flex-start;}
.docskin .ex-phead-text{display:flex;flex-direction:column;gap:2px;min-width:0;}
.docskin .ex-panel-ic{width:22px;height:22px;flex:none;color:var(--label);}
.docskin .ex-kicker{font-size:9px;font-weight:650;letter-spacing:.12em;text-transform:uppercase;line-height:1.35;color:var(--label);}
.docskin .ex-ptitle{font-size:14.5px;font-weight:700;line-height:1.3;}
.docskin .ex-psub{font-size:12px;line-height:1.4;color:var(--muted);}
.docskin .ex-pt-dark .ex-ptitle{font-size:16px;}
.docskin .ex-pt-dark .ex-kicker,.docskin .ex-pt-dark .ex-psub,.docskin .ex-pt-dark .ex-panel-ic{color:var(--on-emph-soft);}
.docskin .ex-text{font-size:13px;line-height:1.5;}
.docskin .ex-text p{margin:0 0 6px;}
.docskin .ex-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:9px;}
.docskin .ex-list li{font-size:12.5px;font-weight:600;line-height:1.35;}
.docskin .ex-note{margin-top:auto;font-size:11.5px;line-height:1.45;color:var(--ink);background:color-mix(in srgb,var(--ink) 6%,var(--paper-2));border-radius:5px;padding:9px 12px;}

/* ── the card atom ──────────────────────────────────────────────────────── */
.docskin .ex-cards{position:relative;display:grid;gap:var(--ex-sg);}
.docskin .ex-l-stack{grid-template-columns:minmax(0,1fr);}
.docskin .ex-l-grid{grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:10px;}
.docskin .ex-l-row{grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:12px;}
.docskin .ex-l-chain{grid-template-columns:repeat(var(--n),minmax(0,1fr));column-gap:22px;row-gap:8px;}
.docskin .ex-l-chain.has-out{grid-auto-flow:column;grid-template-rows:auto auto;}
.docskin .ex-card{position:relative;display:flex;flex-direction:column;gap:3px;min-width:0;background:var(--paper);border:1px solid var(--rule-table);border-radius:5px;padding:9px 12px;}
.docskin .ex-card-head{display:flex;flex-direction:column;gap:2px;min-width:0;}
.docskin .ex-card-main{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 auto;}
.docskin .ex-title{font-size:13px;font-weight:650;line-height:1.3;color:var(--ink);overflow-wrap:break-word;hyphens:auto;}
.docskin .ex-body{font-size:11.5px;line-height:1.42;color:var(--muted);overflow-wrap:break-word;}
.docskin .ex-card.has-ai .ex-card-head{padding-right:18px;}
.docskin .ex-card .ex-ai{position:absolute;top:8px;right:9px;width:14px;height:14px;color:var(--ex-hue,var(--label));}
.docskin .ex-card.has-ic{flex-direction:row;align-items:center;gap:11px;}
.docskin .ex-card-ic{flex:none;width:30px;height:30px;padding:7px;border-radius:50%;background:var(--label);color:var(--paper);}
.docskin :is(.ex-l-grid,.ex-l-row,.ex-l-chain) .ex-card.has-ic{flex-direction:column;align-items:stretch;gap:8px;}
.docskin :is(.ex-l-grid,.ex-l-row,.ex-l-chain) .ex-card-ic{width:26px;height:26px;padding:0;border-radius:0;background:none;color:var(--label);}
.docskin .ex-num{font-size:21px;font-weight:700;line-height:1.1;letter-spacing:-.01em;color:var(--ink);font-variant-numeric:tabular-nums;margin-bottom:4px;}
.docskin .ex-card.has-num{padding-top:13px;}
.docskin .ex-rule{position:absolute;top:-1px;left:12px;width:26px;height:3px;background:var(--ink);}
.docskin .ex-badge{display:inline-flex;align-items:center;justify-content:center;align-self:flex-start;width:18px;height:18px;margin-top:6px;border-radius:50%;
  background:var(--ex-hue,var(--ink));color:var(--paper);font-family:var(--font-mono);font-size:9.5px;font-weight:700;}
.docskin .ex-quote{font-size:11.5px;font-style:italic;line-height:1.4;color:var(--muted);}
.docskin .ex-out{margin-top:5px;padding-top:6px;border-top:1px solid var(--rule);}
.docskin .ex-out-label,.docskin .ex-sec-label{font-size:8.5px;font-weight:650;letter-spacing:.12em;text-transform:uppercase;line-height:1.4;color:var(--muted);}
.docskin .ex-out-title{font-size:12.5px;font-weight:650;line-height:1.3;color:var(--ink);}
.docskin .ex-out-body{font-size:11px;line-height:1.4;color:var(--muted);}
.docskin .ex-l-chain>.ex-out{margin:0;border-top:0;border-radius:5px;padding:9px 12px;background:color-mix(in srgb,var(--ink) 6%,var(--paper-2));}
.docskin .ex-l-chain>.ex-out-none{visibility:hidden;}
.docskin .ex-l-chain>.ex-card:not(.ex-chain-last)::after{content:"";position:absolute;top:50%;right:-15px;width:8px;height:8px;
  border-top:1.5px solid var(--ex-line);border-right:1.5px solid var(--ex-line);transform:translateY(-50%) rotate(45deg);}
.docskin .ex-secs{display:flex;flex-direction:column;gap:12px;}
.docskin .ex-sec+.ex-sec .ex-sec-label{color:var(--label);}
.docskin .ex-sec-text{font-size:12.5px;line-height:1.45;color:var(--ink);margin-top:2px;}
.docskin .ex-card .ex-chips{margin-top:6px;}

/* Chips and legend swatches come before the categories, so a category can colour them. */
.docskin .ex-chips{display:flex;flex-wrap:wrap;gap:6px;}
.docskin .ex-chip{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:600;line-height:1.2;padding:4px 11px;border-radius:999px;
  border:1px solid var(--rule-solid);background:var(--paper);color:var(--ink);}
.docskin .ex-sw{position:relative;display:inline-block;flex:none;width:22px;height:13px;border-radius:3px;background:var(--paper);border:1px solid var(--rule-solid);}

/* Categories: the hue sets the variables, the style says how the card draws them. */
${hueVars}
.docskin .ex-cs-tint{background:var(--ex-tint,var(--paper));border-color:color-mix(in srgb,var(--ex-hue,var(--rule-solid)) 60%,transparent);}
.docskin .ex-cs-outline{border-color:var(--ex-hue,var(--rule-solid));}
.docskin .ex-cs-bar{border-left:3px solid var(--ex-hue,var(--ink));}
.docskin .ex-al-end .ex-cs-bar{border-left-width:1px;border-left-color:var(--rule-table);border-right:3px solid var(--ex-hue,var(--ink));}
.docskin .ex-cs-dashed{border-style:dashed;border-color:var(--ex-hue,var(--rule-solid));background:transparent;}
.docskin .ex-cs-dark{background:var(--emph);border-color:var(--emph);color:var(--on-emph);}
.docskin :is(.ex-cs-tint,.ex-cs-outline,.ex-cs-bar,.ex-cs-dashed) .ex-kicker{color:var(--ex-hue,var(--label));}
.docskin .ex-cs-dark :is(.ex-title,.ex-mx-name){color:var(--on-emph);}
.docskin .ex-cs-dark :is(.ex-body,.ex-kicker,.ex-mx-sub){color:var(--on-emph-soft);}

/* Card tones: dark (navy emphasis), dashed (optional, future, plug-in), ghost (quiet), focus (the one answer). */
.docskin .ex-card.ex-tone-dark{background:var(--emph);border-color:var(--emph);color:var(--on-emph);}
.docskin .ex-tone-dark :is(.ex-title,.ex-mx-name,.ex-num){color:var(--on-emph);}
.docskin .ex-tone-dark :is(.ex-body,.ex-kicker,.ex-quote,.ex-mx-sub){color:var(--on-emph-soft);}
.docskin .ex-card.ex-tone-dashed{border-style:dashed;border-color:var(--rule-solid);background:transparent;}
.docskin .ex-card.ex-tone-ghost{border-color:transparent;background:color-mix(in srgb,var(--ink) 6%,var(--paper-2));}
.docskin .ex-card.ex-tone-focus{border-color:var(--accent);background:var(--accent-tint);}
.docskin .ex-tone-focus>.ex-rule{background:var(--accent);}
/* A dark card with sections: the head is the navy band, the sections a plain box under it. */
.docskin .ex-card.ex-split{padding:0;gap:8px;background:transparent;border:0;color:var(--ink);}
.docskin .ex-split>.ex-card-head{background:var(--emph);color:var(--on-emph);border-radius:5px;padding:12px 16px 14px;min-height:62px;}
.docskin .ex-split>.ex-card-head .ex-title{color:var(--on-emph);font-size:14px;}
.docskin .ex-split>.ex-card-head .ex-kicker{color:var(--on-emph-soft);}
.docskin .ex-card-rest{flex:1 1 auto;display:flex;flex-direction:column;gap:10px;background:var(--paper);border:1px solid var(--rule-table);border-radius:5px;padding:12px 16px;}
.docskin .ex-split .ex-card-rest .ex-body{color:var(--muted);}

/* Chips: pills under a card, a panel, or a banner. */
.docskin .ex-chip.ex-cs-tint,.docskin .ex-chip.ex-cs-outline,.docskin .ex-chip.ex-cs-bar{color:var(--ex-hue,var(--ink));border-left-width:1px;}
.docskin .ex-pt-dark .ex-chips{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:8px;}
.docskin .ex-pt-dark .ex-chip{justify-content:center;background:transparent;border-color:var(--on-emph-soft);color:var(--on-emph);}
.docskin .ex-al-center .ex-chips{justify-content:center;}
.docskin .ex-ic{width:12px;height:12px;flex:none;}

/* ── matrix: row labels, cells, spanning heads and side notes ─────────── */
.docskin .ex-mx{position:relative;display:grid;--ex-sg:8px;gap:var(--ex-sg) 10px;align-items:stretch;}
.docskin .ex-mx-corner,.docskin .ex-mx-head{align-self:end;font-size:9.5px;font-weight:650;letter-spacing:.13em;text-transform:uppercase;line-height:1.3;color:var(--label);padding-bottom:2px;}
.docskin .ex-mx-corner{color:var(--muted);}
.docskin .ex-mx-hsub{font-size:10.5px;font-weight:400;letter-spacing:0;text-transform:none;color:var(--muted);}
.docskin .ex-mx-label{display:flex;flex-direction:column;justify-content:center;min-width:0;padding:4px 0;}
.docskin .ex-mx-label.ex-card{padding:9px 12px;}
.docskin .ex-mx-name{font-size:12.5px;font-weight:650;line-height:1.3;color:var(--ink);}
.docskin .ex-mx-sub{font-size:10.5px;line-height:1.35;color:var(--muted);}
.docskin .ex-mx-label.ex-card .ex-mx-sub{font-weight:650;color:var(--ex-hue,var(--label));}
.docskin .ex-mx-body{font-size:10.5px;line-height:1.35;color:var(--muted);}
.docskin .ex-mx-pill{align-items:center;text-align:center;background:color-mix(in srgb,var(--label) 14%,var(--paper));border-radius:5px;padding:8px 10px;}
.docskin .ex-mx-pill .ex-mx-name{color:var(--label);}
.docskin .ex-mx-pill.ex-tone-dark{background:var(--emph);}
.docskin .ex-mx-pill.ex-tone-dark .ex-mx-name{color:var(--on-emph);}
.docskin .ex-mx-cell{display:flex;align-items:center;min-width:0;font-size:12.5px;line-height:1.4;color:var(--ink);background:var(--paper);border:1px solid var(--rule-table);border-radius:5px;padding:8px 12px;}
.docskin .ex-mx-card{justify-content:center;padding:8px 10px;}
.docskin .ex-mx-card .ex-title{font-size:12.5px;}
.docskin .ex-mx-on{border-color:var(--ink);font-weight:650;}
.docskin .ex-mx-side{min-width:0;border-left:2px solid var(--label);padding:2px 0 2px 12px;}
.docskin .ex-mx-side-title{font-size:12.5px;font-weight:650;line-height:1.3;color:var(--label);}
.docskin .ex-mx-side-body{font-size:11px;line-height:1.4;color:var(--muted);margin-top:3px;}
.docskin .ex-mx-sidehead{padding-left:14px;}

/* ── columns: a head over a stack, an optional checked foot ─────────────── */
.docskin .ex-columns{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));grid-template-rows:auto 1fr;grid-auto-flow:column;gap:8px 10px;}
.docskin .ex-columns.has-foot{grid-template-rows:auto 1fr auto;}
.docskin .ex-col-head{border-radius:5px;padding:8px 12px;min-width:0;}
.docskin .ex-ct-tint{background:color-mix(in srgb,var(--ink) 7%,var(--paper-2));}
.docskin .ex-ct-dark{background:var(--emph);color:var(--on-emph);}
.docskin .ex-ct-plain{background:var(--paper);border:1px solid var(--rule-table);}
.docskin .ex-ct-dashed{border:1px dashed var(--rule-solid);}
.docskin .ex-col-title{font-size:12.5px;font-weight:700;line-height:1.3;}
.docskin .ex-ct-tint .ex-col-title{font-size:10px;letter-spacing:.13em;text-transform:uppercase;color:var(--label);}
.docskin .ex-col-sub{font-size:10.5px;line-height:1.35;color:var(--muted);}
.docskin .ex-ct-dark :is(.ex-col-sub,.ex-kicker){color:var(--on-emph-soft);}
.docskin .ex-col-body{display:flex;flex-direction:column;gap:8px;min-width:0;}
.docskin .ex-col-foot{display:flex;align-items:flex-start;gap:6px;font-size:10.5px;line-height:1.35;color:var(--ink);background:var(--paper);border:1px solid var(--rule-table);border-radius:5px;padding:7px 10px;}
.docskin .ex-col-foot .ex-ic{margin-top:1px;color:var(--label);}
.docskin .ex-col-foot-none{visibility:hidden;}

/* ── hub: the shared core in the middle ─────────────────────────────────── */
.docskin .ex-hub{position:relative;flex:1 1 auto;display:flex;align-items:center;justify-content:center;padding:20px 0;}
.docskin .ex-hub-disc{position:relative;z-index:1;width:min(100%,210px);aspect-ratio:1;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:2px;text-align:center;padding:24px;background:var(--emph);color:var(--on-emph);box-shadow:0 0 0 16px color-mix(in srgb,var(--emph) 12%,var(--paper-2));}
.docskin .ex-hub-kicker{font-size:8.5px;font-weight:650;letter-spacing:.14em;text-transform:uppercase;color:var(--on-emph-soft);}
.docskin .ex-hub-title{font-size:21px;font-weight:700;line-height:1.15;}
.docskin .ex-hub-sub{font-size:12.5px;line-height:1.3;}
.docskin .ex-hub-lines{margin-top:6px;font-size:10.5px;line-height:1.4;color:var(--on-emph-soft);}
.docskin .ex-hub.spoke-l::before,.docskin .ex-hub.spoke-r::after{content:"";position:absolute;top:50%;border-top:1px solid var(--ex-line);}
.docskin .ex-hub.spoke-l::before{left:0;right:50%;}
.docskin .ex-hub.spoke-r::after{left:50%;right:0;}

/* ── connectors: arrow panels and bracket rails ─────────────────────────── */
.docskin .ex-arrow{display:flex;align-items:center;justify-content:center;min-width:26px;}
.docskin .ex-arrow-disc{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:50%;background:var(--label);color:var(--paper);}
.docskin .ex-arrow-ic{width:14px;height:14px;}
.docskin .ex-br{--ex-rail:14px;}
.docskin .ex-br-right :is(.ex-cards,.ex-mx){padding-right:calc(var(--ex-rail) * 2);}
.docskin .ex-br-left :is(.ex-cards,.ex-mx){padding-left:calc(var(--ex-rail) * 2);}
.docskin .ex-br-item{position:relative;}
.docskin .ex-br .ex-br-item::after{content:"";position:absolute;top:50%;width:var(--ex-rail);border-top:1px solid var(--ex-line);}
.docskin .ex-br-right .ex-br-item::after{left:100%;}
.docskin .ex-br-left .ex-br-item::after{right:100%;}
.docskin .ex-br .ex-br-item::before{content:"";position:absolute;top:calc(var(--ex-sg) / -2 - 1px);bottom:calc(var(--ex-sg) / -2 - 1px);border-left:1px solid var(--ex-line);}
.docskin .ex-br-right .ex-br-item::before{left:calc(100% + var(--ex-rail));}
.docskin .ex-br-left .ex-br-item::before{right:calc(100% + var(--ex-rail));}
.docskin .ex-br .ex-br-first::before{top:50%;}
.docskin .ex-br .ex-br-last::before{bottom:50%;}
.docskin .ex-br .ex-br-first.ex-br-last::before{display:none;}
.docskin .ex-br :is(.ex-cards,.ex-mx)::after{content:"";position:absolute;top:50%;width:calc(var(--ex-rail) + var(--ex-gx));border-top:1px solid var(--ex-line);}
.docskin .ex-br-right :is(.ex-cards,.ex-mx)::after{right:calc(var(--ex-gx) * -1);}
.docskin .ex-br-left :is(.ex-cards,.ex-mx)::after{left:calc(var(--ex-gx) * -1);}
.docskin .ex-br :is(.ex-cards,.ex-mx)::before{content:"";position:absolute;z-index:1;top:calc(50% - 3px);width:7px;height:7px;border-radius:50%;background:var(--ink);}
.docskin .ex-br-right :is(.ex-cards,.ex-mx)::before{right:calc(var(--ex-rail) - 3px);}
.docskin .ex-br-left :is(.ex-cards,.ex-mx)::before{left:calc(var(--ex-rail) - 3px);}

/* A nested block drawn by its own renderer, without its frame chrome. */
.docskin .ex-embed{min-width:0;}
.docskin .ex-embed .diagram{margin:0;border:0;background:none;padding:0;}
.docskin .ex-embed .diagram-head{display:none;}
/* A drawing in a panel shrinks to the panel, as on a slide: a board never scrolls inside itself. */
.docskin .ex-embed .diagram-stage svg{min-width:0!important;}

/* ── furniture: takeaway, legend, source ────────────────────────────────── */
.docskin .ex-take{margin-top:14px;font-size:13px;font-weight:650;line-height:1.45;color:var(--ink);background:color-mix(in srgb,var(--ink) 7%,var(--paper-2));border-radius:4px;padding:9px 16px;}
.docskin .ex-legend{display:flex;flex-wrap:wrap;gap:6px 22px;margin-top:12px;font-size:10.5px;line-height:1.3;color:var(--muted);}
.docskin .ex-lg-item{display:inline-flex;align-items:center;gap:7px;}
.docskin .ex-sw .ex-ai{position:absolute;top:-6px;right:-6px;width:10px;height:10px;color:var(--ex-hue,var(--label));}
.docskin .ex-src{margin-top:10px;font-size:10px;line-height:1.4;color:var(--soft);}
.docskin .ex-src p,.docskin .ex-take p{margin:0;}

/* ── narrow: one column, no rails ───────────────────────────────────────── */
@container ex (max-width:620px){
  .docskin :is(.ex-grid,.ex-sub,.ex-l-grid,.ex-l-row,.ex-mx,.ex-columns){grid-template-columns:minmax(0,1fr)!important;}
  .docskin :is(.ex-panel,.ex-arrow){grid-column:auto;grid-row:auto;}
  .docskin :is(.ex-cards,.ex-mx)>*{grid-column:auto!important;grid-row:auto!important;}
  .docskin :is(.ex-a-right,.ex-a-left) .ex-arrow-disc{transform:rotate(90deg);}
  .docskin .ex-l-chain,.docskin .ex-l-chain.has-out,.docskin .ex-columns,.docskin .ex-columns.has-foot{grid-template-columns:minmax(0,1fr);grid-auto-flow:row;grid-template-rows:none;}
  .docskin .ex-l-chain>.ex-card:not(.ex-chain-last)::after{display:none;}
  .docskin .ex-l-chain>.ex-out-none,.docskin .ex-col-foot-none{display:none;}
  /* Stacked, a column head no longer sits over its column: drop it. */
  .docskin .ex-mx-head,.docskin .ex-mx-corner{display:none;}
  .docskin .ex-mx-label{margin-top:6px;}
  .docskin .ex-br :is(.ex-cards,.ex-mx){padding-left:0;padding-right:0;}
  .docskin .ex-br .ex-br-item::before,.docskin .ex-br .ex-br-item::after,.docskin .ex-br :is(.ex-cards,.ex-mx)::before,.docskin .ex-br :is(.ex-cards,.ex-mx)::after{display:none;}
  .docskin .ex-hub::before,.docskin .ex-hub::after{display:none;}
  .docskin .ex-bar-v>.ex-box{writing-mode:horizontal-tb;transform:none;}
  .docskin .ex-pt-dark .ex-chips{display:flex;}
}
@media print{.docskin .ex{break-inside:avoid;}}
/* A slide sets presentation sizes on every p and li; an exhibit keeps its own. */
.docskin.slide .slide-inner .ex :is(p,li){font-size:inherit;line-height:inherit;max-width:none;}
.docskin.slide .slide-inner .ex li{font-size:12.5px;line-height:1.35;}
`;
