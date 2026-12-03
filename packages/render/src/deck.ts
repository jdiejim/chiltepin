/**
 * Slide-deck assembly — turns a document into a self-contained presentation
 * deck: one slide for the cover and one per section, with keyboard / button /
 * jump navigation. Each slide is a `.docskin` paper card with a hairline edge.
 *
 * The output is a single HTML file with inline CSS + a tiny vanilla-JS
 * controller (no runtime dependency), so it opens straight in a browser.
 * Pure string-building on top of {@link renderSlides} — browser-safe, no I/O.
 */

import type { Document } from 'chiltepin-core';
import { renderSlides, type RenderPartsOptions } from './parts.js';
import { schemeMarkup } from './document.js';

const ESC: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ESC[c] ?? c);

const DECK_CSS = `
*{box-sizing:border-box;}
html,body{margin:0;height:100%;}
/* Deck chrome in the editorial skin (DESIGN.md): role tokens only, so the deck
   follows the same light/dark sets the document does. Hairlines, no shadows,
   no filled pills; the small labels are mono eyebrows. */
body{background:var(--paper-2);font-family:var(--font-body);color:var(--ink);}
.deck{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px 24px 80px;}
/* Every slide is the same 16:9 stage, sized to fit the viewport: a paper card
   with a hairline edge. */
.docskin.slide{display:none;position:relative;width:min(94vw, calc((100vh - 116px) * 16 / 9), 1120px);aspect-ratio:16/9;margin:0 auto;
  padding:26px 44px 24px;border:1px solid var(--rule-solid);border-radius:6px;box-shadow:none;
  overflow:hidden;background:var(--paper);--scale:1.5;}
.docskin.slide.active{display:flex;flex-direction:column;}
/* The slide is a size container, so its header type scales with the stage the
   way the fitted content does: a small window shows a small slide, not a big
   title over a shrunken exhibit. */
.docskin.slide{container-type:inline-size;}
/* Slide header: title top-left, section top-right, hairline rule beneath. */
.slide-hd{flex:0 0 auto;display:flex;justify-content:space-between;align-items:baseline;gap:18px;
  margin-bottom:20px;padding-bottom:14px;border-bottom:1px solid var(--rule);}
/* The action title is a sentence the slide proves, set in the serif. */
.slide-hd-l{font-family:var(--font-serif);font-weight:700;font-size:min(25px,2.3cqi);line-height:1.18;letter-spacing:-.005em;color:var(--ink);min-width:0;}
/* The supporting line under an action title: the sentence that makes the
   title an argument. Fixed size — it belongs to the header, not the exhibit. */
.slide-hd-sub{font-family:var(--font-body);font-weight:400;font-size:min(15px,1.4cqi);line-height:1.45;color:var(--muted);letter-spacing:0;margin-top:6px;max-width:78ch;}
.slide-hd-r{display:flex;align-items:center;gap:14px;font-family:var(--font-mono);font-size:11px;text-transform:uppercase;letter-spacing:.14em;color:var(--soft);font-weight:500;white-space:nowrap;}
/* Deck tracker: the parts of the deck with the current one lit — "you are
   here", the strip every long consulting deck carries. Outlined mono chips;
   the current part is told apart by weight and an ink edge, never by colour alone. */
.slide-track{display:flex;align-items:center;gap:6px;}
.slide-track-part{font-size:9.5px;letter-spacing:.1em;color:var(--soft);padding:2px 8px;border:1px solid var(--rule-solid);border-radius:2px;background:var(--paper);line-height:1.4;}
.slide-track-part.on{color:var(--ink);border-color:var(--ink);font-weight:600;}
.slide-ft-src{flex:1 1 auto;text-align:center;color:var(--soft);text-transform:none;letter-spacing:.02em;}
/* Text on a stage reads at presentation scale with a comfortable measure —
   never stretched edge to edge. */
/* Presentation sizes, not page sizes: a stage is read from across a room, so
   body copy runs a few points larger than the 15px a page column uses. The
   measure stays capped — long lines are harder to follow on a screen than on
   paper, not easier. */
.docskin.slide .slide-inner p{font-size:19px;line-height:1.6;max-width:58ch;}
.docskin.slide .slide-inner li{font-size:17.5px;line-height:1.55;max-width:56ch;}
.docskin.slide .slide-inner .section-lede{font-size:19px;max-width:58ch;}
/* Content is scaled to fit the slide (JS), so there's no scrolling. */
.slide-content{flex:1 1 auto;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;}
/* Heavier slides (stacked blocks / lots of prose) sit at the top; light ones stay
   centered. A heading marker ({top}/{center}/{bottom}) forces alignment. */
.slide-content.sl-top{align-items:flex-start;}
.slide-content.sl-bottom{align-items:flex-end;}
/* Shrink-wrap the content so fit() can scale small blocks UP to fill the slide
   (a full-width inner could only ever be scaled down). max-width keeps wide
   diagrams/tables within the slide. */
.slide-inner{display:inline-block;width:auto;max-width:100%;transform-origin:center center;}
.slide-content.sl-top .slide-inner,.slide-content.sl-bottom .slide-inner{width:100%;}
/* The transform origin must match the flex alignment: a top-aligned inner
   scaling toward its own center keeps its layout-box top and slides its
   CONTENT down by (1-s)*H/2 — tall content ended up clipped at the stage
   bottom while empty space sat above. */
.slide-content.sl-top .slide-inner{transform-origin:top center;}
.slide-content.sl-bottom .slide-inner{transform-origin:bottom center;}
/* A divider is a full-width band — never shrink-wrap its slide. */
.slide-inner:has(.dvd){width:100%;}
/* auto-fit card grids (drivers/options) need the full stage width — inside a
   shrink-wrapped inner they collapse to fewer columns and wrap lopsidedly. */
.slide-inner:has(.dv-grid),.slide-inner:has(.op-grid){width:100%;}
/* An exhibit is the whole stage. It lays out at the full stage width
   (1120px less the slide padding) whatever the window, and the fitter scales
   the composition as one picture, the way a slide does — it never falls
   back to the stacked phone layout. Its status tag moves up into the slide
   header. */
.slide-inner:has(.ex){width:1032px;max-width:none;flex:none;}
/* A figure with callouts is a screenshot and its key: it takes the stage width,
   so the key sits beside the image, and the fitter scales it for height. */
.docskin.slide .slide-inner:has(.fig-callouts){width:100%;}
.docskin.slide .fig-callouts{margin:0;}
.docskin.slide .ex{margin:0;container-type:normal;padding:12px 14px 10px;}
.docskin.slide .ex-top{display:none;}
/* Tall TEXT lists (checklists, takeaways, steps, glossaries, long prose
   lists) break into columns on the stage — horizontal space instead of one
   skinny centered strip that fit() would shrink. The deck JS adds the class
   by item count: 4+ → two columns, 8+ → three. */
/* display:block beats the containers' own flex-column (multicol is ignored on
   flex boxes); .docskin.slide outweighs the house .docskin .ls-list rules. */
.docskin.slide .sl-cols-2{display:block;columns:2;column-gap:40px;width:100%;}
.docskin.slide .sl-cols-3{display:block;columns:3;column-gap:34px;width:100%;}
.docskin.slide .sl-cols-2>*,.docskin.slide .sl-cols-3>*{break-inside:avoid;margin-bottom:12px;}
.slide-inner:has(.sl-cols-2),.slide-inner:has(.sl-cols-3){width:100%;}
/* Code owns the stage width — a shrink-wrapped <pre> read at 0.5x; full-width
   it only ever scales for height. */
.docskin.slide .slide-inner:has(pre){width:100%;}
/* Code presents at presentation scale: the type starts big (16px vs the doc's
   12.5px) and the fitter scales DOWN only if it must — so every code slide
   shows the largest readable type that fits the stage. Gallery cards keep
   their compact grid size. */
.docskin.slide .code-block pre{font-size:16px;line-height:1.5;padding:18px 22px;}
.docskin.slide .code-block{margin:10px 0;}
.docskin.slide .code-header{font-size:12px;padding:9px 16px;}
/* A tall lone snippet splits into a two-column spread (deck JS) — half the
   height, so the type stays at presentation size and fills the stage. */
.sl-code-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px;width:100%;align-items:start;}
.sl-code-cols .code-block{margin:0;}
/* Columns are narrower than the longest line — wrap instead of clipping
   (slides can't scroll horizontally). */
.sl-code-cols pre{white-space:pre-wrap;word-break:break-word;}
/* A lone short prose fragment (a hero exhibit's intro that spilled to its own
   slide) reads as a deliberate STATEMENT — larger, centered, measured. */
.docskin.slide .sl-statement .prose p{font-size:21px;line-height:1.6;max-width:46ch;margin-left:auto;margin-right:auto;text-align:center;color:var(--muted);}
/* Consulting split layout ({split} heading marker): message left, exhibit right. */
.slide-content.sl-split .slide-inner{display:grid;grid-template-columns:2fr 3fr;gap:38px;align-items:center;width:100%;}
.sl-msg{display:flex;flex-direction:column;gap:8px;min-width:0;}
.docskin.slide .sl-msg p{font-size:19.5px;line-height:1.55;max-width:none;}
.docskin.slide .sl-msg li{font-size:18px;max-width:none;}
.sl-exhibit{min-width:0;}
.sl-exhibit .diagram{margin:0;}
/* Slide footer: doc title left, page number right — a mono eyebrow row. */
.slide-ft{flex:0 0 auto;display:flex;justify-content:space-between;align-items:center;gap:12px;
  margin-top:14px;padding-top:10px;border-top:1px solid var(--rule);
  font-family:var(--font-mono);font-size:9.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--soft);}
.docskin.slide .section-head{display:none;}              /* the slide header replaces it */
.docskin.slide .section-block{margin:0;}
.docskin.slide .diagram{margin:0 auto;}
/* Diagrams shed their page-card chrome on the stage — the slide IS the card,
   so a bordered box inside it reads as clutter. The tag pill and fig number
   drop too (the slide header already names the block); the diagram's own
   title stays when it has one, at presentation scale. */
.docskin.slide .diagram{border:none;background:transparent;padding:0;box-shadow:none;border-radius:0;}
.docskin.slide .diagram-head{border-bottom:none;padding-bottom:0;margin-bottom:12px;}
.docskin.slide .diagram-tag,.docskin.slide .diagram-fignum{display:none;}
.docskin.slide .diagram-head:not(:has(.diagram-title)){display:none;}
.docskin.slide .diagram-title{font-size:19px;}
/* A benchmark table on the stage is the exhibit: it claims the full width, and
   its rows tighten so the fitter has less height to scale away — the numbers
   are the whole point, they stay big. */
.docskin.slide .slide-inner:has(.benchmark){width:100%;}
.docskin.slide .benchmark{margin:0;}
.docskin.slide .bm-slot{padding:8px 10px;}
.docskin.slide .bm-table td.bm-metric{padding:8px 16px 8px 2px;}
.docskin.slide .bm-table th.bm-subj,.docskin.slide .bm-table th.bm-metric{padding-top:2px;padding-bottom:10px;}
.docskin.slide .bm-val{font-size:16.5px;}
.docskin.slide .bm-row-label{font-size:15px;}
.docskin.slide .bm-table th.bm-subj{font-size:16.5px;}
/* ── The legibility floor ───────────────────────────────────────────────────
   A page is read at 40cm, so the library sets its eyebrows, chips, captions
   and secondary values at 9–11px. A stage is read from across a room, and the
   fitter can only shrink an exhibit further — measured across a deck of one
   block per slide, those labels were arriving at 5–8px.
   Every non-SVG label that measured under 12px is listed here, at 12.5px:
   still clearly secondary next to 15–16px body text, still legible after a
   0.8 scale-down. Re-derive the list by walking a one-block-per-slide deck
   and collecting classes whose computed font-size is under 12px.
   SVG diagram labels are deliberately absent — their wrap widths are computed
   against the current size and baked into the viewBox, so they move as their
   own change, per diagram. */
/* eyebrows, kickers, and the small labels that name a value */
.docskin.slide :is(.a-label,.ac-title,.accent,.agenda-dur,.agenda-owner,.al-foot-label,
.am-area-label,.bm-metric,.bm-subj-sub,.callout-title,.cp-result-kicker,.ct-label,.ctx-idx,
.ctx-num,.dd-label,.dv-sub,.dvd-kicker-text,.env-g-label,.env-r-label,.ep-section,.hm-bound,
.k,.kan-head,.layer-kicker,.layer-src,.mx-corner,.op-kicker,.pa-sec-label,.pa-tool,.pc-head,
.pr-kicker,.pr-label,.pt-cat,.pt-kicker,.pt-label,.section-num,.slo-v-label,.sp-label,.sp-step,
.st-ac-label,.stat-label,.stp-code-head,.stt-status-h,.swot-label,.tem-role,.tl-date,.ts-spec){font-size:12.5px;}
/* chips, pills, and status tokens */
.docskin.slide :is(.am-tile,.cg-tag,.cg-type,.dv-tag,.inv-status,.inv-tag,.kan-card-tag,
.op-verdict,.pill,.pl-hex,.rk-sev,.rk-status,.sc-weight,.sc-winner,.st-chip,.story-chip,
.stt-pill,.tr-chip){font-size:12.5px;}
/* notes, captions, and secondary values */
.docskin.slide :is(.am-area-desc,.bm-cap,.dd-ex,.dd-sign,.ep-auth,.ep-req,.item,.okr-owner,
.okr-pct,.op-how,.pl-usage,.pr-var,.pull-attr,.rk-meta,.rk-owner,.sc-note,.slo-caption,
.slo-window,.st-id,.tbl-note,.tr-io-label,.tr-mono,.ts-note,
.cover-meta,.edge-step,.jr-emotion-label,.stt-key){font-size:12.5px;}
/* ── Tabular exhibits present at full width ─────────────────────────────────
   Every table in the library is already width:100% — but .slide-inner
   shrink-wraps (so the fitter can scale a lone small block UP), which means
   100% resolves against the table's own intrinsic width. A three-row table
   came out at 27% of the stage, and the fitter's 1.47× cap could not rescue
   it. Hand the inner the whole stage instead and take the size from type
   rather than from transform: a table laid out at 16px beats a 13px table
   scaled 1.5×, because the scale enlarges the hairlines and shadows too. */
.docskin.slide .slide-inner:has(table),
.docskin.slide .slide-inner:has(.heatmap),
.docskin.slide .slide-inner:has(.glossary){width:100%;}
.docskin.slide :is(.pres-table,.mx-grid,.sc-table,.stt-table,.trk,.bm-table){font-size:18px;}
.docskin.slide :is(.pres-table,.sc-table,.stt-table,.trk) :is(th,td){padding-top:11px;padding-bottom:11px;}
.docskin.slide :is(.pres-table,.mx-grid,.sc-table,.stt-table,.trk,.bm-table) thead :is(th,td){font-size:12.5px;}
.docskin.slide .sc-foot td{font-size:12.5px;}
.docskin.slide .mx-cell{font-size:16px;}
/* Their page-card chrome goes the way the diagrams' did — the slide is the card. */
.docskin.slide :is(.mx-scroll,.sc-scroll,.hm-scroll,.bm-scroll){border:none;box-shadow:none;padding:0;background:transparent;}
.docskin.slide .hm-cell{font-size:14px;min-height:40px;}
.docskin.slide .hm-col{font-size:13px;}
.docskin.slide .glossary .row{grid-template-columns:240px 1fr;padding:11px 0;}
.docskin.slide :is(.glossary dt,.glossary dd){font-size:16px;}
/* ── Card and list exhibits take the stage width too ────────────────────────
   Same lesson as the tables, for the blocks built from HTML rather than a
   viewBox. Shrink-wrapped, they sit at their page width and the fitter's
   text cap (1.06) can barely enlarge them: a checklist covered 30% of the
   stage, a status board 52%. Diagrams and images keep the shrink-wrap — an
   SVG scales cleanly, a card layout would rather have the room. */
.docskin.slide .slide-inner:has(:is(.anatomy,.cg-rail,.ct,.dodont,.envelope,.kanban,
.layer-stack,.list-block,.okr,.pc,.prompt,.slo,.spec,.stat-row,.stories,.story,
.team,.trace)){width:100%;}
/* A pull quote and a big number are hero TEXT — width was never what they were
   missing. They keep the shrink-wrap (so the fitter can still enlarge them) and
   the quote reads at statement size instead of page size. */
.docskin.slide .pull-text{font-size:22px;line-height:1.4;}
/* ── Stacked cards go across the stage ──────────────────────────────────────
   On a page a list of cards runs down the column, which on a 16:9 stage is the
   worst possible shape: it drives the fitter's scale down AND leaves the width
   unused. Across the stage they stay whole and stay legible. auto-fit keeps
   the call automatic — as many as fit at a readable width, then wrap — and
   matches how the drivers and options blocks already lay their cards out.
   The row is only right while the cards stay whole: past the wrap point they
   fall to a second row rather than shrinking below the minimum. */
.docskin.slide :is(.slo-list,.okr-list,.st-list,.env-steps,.tr-list){display:grid;align-items:stretch;}
.docskin.slide .slo-list{grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px;}
.docskin.slide .okr-list{grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:16px;}
.docskin.slide .st-list{grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;}
.docskin.slide .env-steps{grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;}
.docskin.slide .tr-list{grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:12px;}
/* Cover (first slide): centered title, no top bar. Ink on paper; the eyebrow
   (kind and tags) is a .t-eyebrow in soft — no accent on the cover. */
.docskin.slide.slide-cover .slide-content{text-align:center;}
.docskin.slide.slide-cover .slide-inner{width:100%;}
.docskin.slide.slide-cover .cover-title{color:var(--ink);}
.docskin.slide.slide-cover .cover-sub{margin:0 auto;color:var(--muted);}
.docskin.slide.slide-cover .cover-meta{margin-bottom:24px;color:var(--soft);font-family:var(--font-mono);font-weight:500;letter-spacing:.14em;}
.docskin.slide.slide-cover .cover-meta .accent{color:var(--soft);}
/* A divider that owns its slide is the title card: center the band's content
   block on the stage with no leftover doc margins. */
.docskin.slide .slide-inner:has(.dvd) .section-block{margin:0;}
.docskin.slide.slide-cover .cover-pad{border-bottom:none;padding-bottom:0;margin-bottom:0;}
.docskin.slide.slide-cover .cover-meta{justify-content:center;}
.deck-nav{position:fixed;left:0;right:0;bottom:0;height:60px;display:flex;align-items:center;justify-content:center;
  gap:14px;background:var(--paper);border-top:1px solid var(--rule-solid);font-family:var(--font-body);font-size:13px;color:var(--ink);z-index:10;}
.deck-btn{appearance:none;border:1px solid var(--rule-solid);background:var(--paper);color:var(--ink);font-size:18px;line-height:1;
  width:38px;height:34px;border-radius:6px;cursor:pointer;}
.deck-btn:hover{background:var(--paper-2);border-color:var(--ink);}
.deck-btn:focus-visible{outline:2px solid var(--link);outline-offset:1px;}
.deck-counter{font-variant-numeric:tabular-nums;color:var(--muted);min-width:54px;text-align:center;}
.deck-sel{max-width:340px;font-family:var(--font-body);font-size:13px;padding:6px 10px;border:1px solid var(--rule-solid);
  border-radius:6px;background:var(--paper);color:var(--ink);}
/* ── Builds ─────────────────────────────────────────────────────────────────
   A diagram with a natural order marks it: data-reveal="n" on the group that
   appears at step n (render: svg/reveal.ts). The controller hides those groups
   (.rv-hide) and reveals one step per press before the deck advances; the step
   just revealed is .is-current and takes the accent for that moment — the
   presentation-time exception to the one-accent rule. Nothing is hidden by
   the markup itself: without JS, in print, and on a {nobuild} slide the
   diagram is whole. Hiding is visibility, not display, so nothing reflows. */
.docskin.slide [data-reveal]{transition:opacity .18s ease-out;}
.docskin.slide .rv-hide{visibility:hidden;opacity:0;}
.docskin.slide :is(.is-current,.is-current *):is(line,path,polyline){stroke:var(--accent)!important;}
.docskin.slide :is(.is-current,.is-current *)[marker-end]{marker-end:url(#skAccent);}
.docskin.slide :is(.is-current,.is-current *):is(rect,circle,polygon,ellipse){stroke:var(--accent)!important;fill:var(--accent-tint)!important;}
.docskin.slide :is(.is-current,.is-current *):is(text){fill:var(--accent)!important;}
/* HTML items: the number badge and the title take the accent. */
.docskin.slide .is-current :is(.stp-num,.step-n){border-color:var(--accent);color:var(--accent);}
.docskin.slide .is-current :is(.stp-title,.step-summary,.tl-label,.sp-d-span,.step-frame-label,.step-actor){color:var(--accent);}
.docskin.slide .is-current .tl-dot{border-color:var(--accent);background:var(--accent-tint);}
.docskin.slide tr.is-current td{color:var(--accent);}
.docskin.slide .edge-step.is-current{color:var(--accent);}
@media (prefers-reduced-motion: reduce){.docskin.slide [data-reveal]{transition:none;}}
/* Visually hidden live region: the build's progress for assistive tech. */
.deck-live{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}
@media print{@page{size:landscape;}.deck-nav{display:none;}.deck{display:block;padding:0;}
  .docskin.slide{display:flex!important;width:100%;aspect-ratio:auto;min-height:96vh;border-radius:0;box-shadow:none;page-break-after:always;}
  .docskin.slide .rv-hide{visibility:visible!important;opacity:1!important;}}
`;

/**
 * Splits the lines of a highlighted `<pre>` (its inner HTML) into two
 * columns of whole lines: the first half, the rest, and how many lines the
 * first holds. `undefined` when the snippet has under `minLines` lines, or
 * is not made of line spans.
 *
 * Every line of a snippet is one `<span class="cl">…</span>` with its line
 * break inside it (`blocks/code.ts`), so the cut falls BETWEEN two line
 * spans. Cutting at the line break itself left the first half one `</span>`
 * short, and the deck then never split any snippet.
 *
 * The deck script carries this function by its source (`DECK_JS`), so it
 * must stay self-contained: no imports, no names from this module.
 */
export function splitCodeColumns(
  html: string,
  minLines: number,
): { first: string; second: string; lines: number } | undefined {
  const rows = html.split(/(?=<span class="cl[ "])/);
  if (rows.length < minLines || (rows[0] ?? '').indexOf('<span class="cl') !== 0) return undefined;
  const balanced = (s: string): boolean => (s.match(/<span/g) || []).length === (s.match(/<\/span/g) || []).length;
  const mid = Math.ceil(rows.length / 2);
  const first = rows.slice(0, mid).join('');
  const second = rows.slice(mid).join('');
  if (!balanced(first) || !balanced(second)) return undefined;
  return { first, second, lines: mid };
}

const DECK_JS = `(function(){
  var slides=[].slice.call(document.querySelectorAll('.slide'));
  if(!slides.length)return;
  // SVGs with only a viewBox have no intrinsic size — inside a shrink-wrapped
  // slide they'd collapse to the 300px browser default. Pin their natural size
  // so fit() can scale them properly (max-width:100% still caps overflow).
  [].slice.call(document.querySelectorAll('.slide svg[viewBox]:not([width])')).forEach(function(sv){
    var vb=sv.viewBox&&sv.viewBox.baseVal;
    if(vb&&vb.width&&vb.height){sv.setAttribute('width',vb.width);sv.setAttribute('height',vb.height);}
  });
  // Tall text lists flow into stage columns (see .sl-cols-* in the CSS):
  // count-based so short lists keep their single column.
  [].slice.call(document.querySelectorAll(
    '.slide .ls-list,.slide .tk-list,.slide .steps,.slide .faq,.slide .glossary,'+
    '.slide .agenda,.slide .spec,.slide .inv-list,.slide .rk-list,'+
    '.slide .slide-inner .prose > ul,.slide .slide-inner .prose > ol'
  )).forEach(function(el){
    var n=el.children.length;
    if(n>=8)el.classList.add('sl-cols-3');
    else if(n>=4)el.classList.add('sl-cols-2');
  });
  // A slide whose only exhibit is ONE tall code block reads at half scale —
  // split the snippet into a two-column spread instead (top-down, left column
  // first, like a printed listing). The cut falls between two line spans, so
  // markup never tears.
  var splitCode=${splitCodeColumns.toString()};
  [].slice.call(document.querySelectorAll('.slide')).forEach(function(sl){
    var inner=sl.querySelector('.slide-inner');
    if(!inner)return;
    var blocks=inner.querySelectorAll('.code-block');
    if(blocks.length!==1)return;
    var pre=blocks[0].querySelector('pre');
    if(!pre)return;
    var cut=splitCode(pre.innerHTML,17);
    if(!cut)return;
    var clone=blocks[0].cloneNode(true);
    pre.innerHTML=cut.first;
    clone.querySelector('pre').innerHTML=cut.second;
    // Line numbers: the second column goes on counting where the first stops.
    var from=parseInt(blocks[0].style.getPropertyValue('--code-start'),10);
    if(!isNaN(from))clone.style.setProperty('--code-start',String(from+cut.lines));
    var wrap=document.createElement('div');
    wrap.className='sl-code-cols';
    blocks[0].parentNode.insertBefore(wrap,blocks[0]);
    wrap.appendChild(blocks[0]);
    wrap.appendChild(clone);
  });
  // Prose-only slides with little text are section STATEMENTS — style them
  // as such instead of leaving a small centered fragment.
  [].slice.call(document.querySelectorAll('.slide')).forEach(function(sl){
    var inner=sl.querySelector('.slide-inner');
    if(!inner)return;
    var hasBlock=inner.querySelector('.section-block,.diagram,pre,table,.dvd,svg,img');
    var text=(inner.textContent||'').trim();
    if(!hasBlock&&text.length>0&&text.length<520)inner.classList.add('sl-statement');
  });
  var jump=document.getElementById('deck-jump'),cur=document.getElementById('deck-cur'),live=document.getElementById('deck-live');
  var i=0;
  // The build phase. bsteps[n] = the elements that appear at step n of the
  // current slide (from data-reveal); bat = the last step revealed so far (-1:
  // none). A press reveals the next step and marks it current; only past the
  // last step does the deck advance. Walking back un-reveals one step at a
  // time. A slide reached backwards, by the jump menu or by URL hash shows
  // its build complete, in its normal rendering — no step is current.
  var bsteps=[],bat=-1;
  function prepBuild(slide,complete){
    var byStep={},max=-1;
    if(!slide.hasAttribute('data-nobuild')){
      [].slice.call(slide.querySelectorAll('[data-reveal]')).forEach(function(el){
        var n=parseInt(el.getAttribute('data-reveal'),10);
        if(isNaN(n)||n<0)return;
        (byStep[n]=byStep[n]||[]).push(el);
        if(n>max)max=n;
      });
    }
    bsteps=[];
    for(var k=0;k<=max;k++)bsteps.push(byStep[k]||[]);
    bat=complete?bsteps.length-1:-1;
    paintBuild(false);
  }
  function paintBuild(stepped){
    bsteps.forEach(function(group,n){
      group.forEach(function(el){
        el.classList.toggle('rv-hide',n>bat);
        el.classList.toggle('is-current',stepped&&n===bat);
      });
    });
    if(live)live.textContent=stepped&&bat>=0?'Step '+(bat+1)+' of '+bsteps.length:'';
  }
  function next(){
    if(bat<bsteps.length-1){bat+=1;paintBuild(true);}
    else show(i+1,'fwd');
  }
  function prev(){
    if(bat>=0){bat-=1;paintBuild(true);}
    else show(i-1,'back');
  }
  function fit(slide){
    var inner=slide.querySelector('.slide-inner'),content=slide.querySelector('.slide-content');
    if(!inner||!content)return;
    inner.style.transform='none';
    // getBoundingClientRect reflects the real rendered size (incl. SVG diagrams),
    // unlike scrollHeight which under-reports for inline SVG → content got clipped.
    // An exhibit reflows: try a few layout widths around the stage width and
    // keep the one that fills the stage at the largest scale. A tall exhibit
    // lays out wider (its cards wrap less, so it gets shorter); a short one
    // lays out narrower and scales up. The composition never stacks.
    if(inner.querySelector('.ex')){
      var cw=content.clientWidth,ch=content.clientHeight,best=null;
      [0.78,0.86,0.94,1,1.08,1.18,1.3,1.42].forEach(function(f){
        var w=Math.round(cw*f);
        inner.style.width=w+'px';
        var h=inner.getBoundingClientRect().height;
        if(!h)return;
        var fs=Math.min(1.5,cw/w,ch/h);
        if(!best||fs>best.s+0.004)best={w:w,s:fs};
      });
      if(best){inner.style.width=best.w+'px';inner.style.transform='scale('+(best.s*0.98)+')';}
      return;
    }
    var r=inner.getBoundingClientRect();
    if(!r.width||!r.height)return;
    // Scale to fit BOTH axes; allow enlarging small content a little so a lone
    // block isn't lost. Text-only slides barely scale up (enlarged prose reads
    // badly); slides with a visual get the gentle ~1.5x cap.
    var visual=inner.querySelector('svg,.diagram,table,pre,.gl-grid,.wf-row,img');
    var cap=visual?1.5:1.08;
    var s=Math.min(cap, content.clientWidth/r.width, content.clientHeight/r.height)*0.98;
    inner.style.transform='scale('+s+')';
  }
  // mode: 'fwd' arrives with the build not started; anything else, complete.
  function show(n,mode){
    i=Math.max(0,Math.min(slides.length-1,n));
    for(var k=0;k<slides.length;k++)slides[k].classList.toggle('active',k===i);
    cur.textContent=i+1; jump.value=String(i);
    fit(slides[i]);
    prepBuild(slides[i],mode!=='fwd');
    // A deck embedded with <iframe srcdoc> has an opaque origin, where
    // replaceState throws a SecurityError. The hash is a convenience, not the
    // navigation itself, so an embedded deck simply goes without it. It keeps
    // the slide index only — never the build step.
    try{history.replaceState(null,'','#'+(i+1));}catch(e){}
  }
  document.getElementById('deck-prev').onclick=function(){prev();};
  document.getElementById('deck-next').onclick=function(){next();};
  jump.onchange=function(){show(parseInt(jump.value,10)||0,'jump');};
  document.addEventListener('keydown',function(e){
    if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' ')next();
    else if(e.key==='ArrowLeft'||e.key==='PageUp')prev();
    else if(e.key==='Backspace'){e.preventDefault();prev();}
    else if(e.key==='Home')show(0,'jump'); else if(e.key==='End')show(slides.length-1,'jump');
  });
  window.addEventListener('resize',function(){fit(slides[i]);});
  var h=parseInt((location.hash||'').replace('#',''),10);
  show(isNaN(h)?0:h-1,'jump');
})();`;

/**
 * Renders a {@link Document} to a self-contained slide-deck HTML string.
 *
 * @param doc - The parsed document.
 * @param opts - Optional internal variable overrides.
 */
export function toSlides(doc: Document, opts: RenderPartsOptions = {}): string {
  const { css, themeVars, title, defs, slides } = renderSlides(doc, opts);

  let secNum = 0;
  // The deck's parts, in order — the tracker's contents.
  const parts: string[] = [];
  for (const sl of slides) {
    if (sl.part !== undefined && !parts.includes(sl.part)) parts.push(sl.part);
  }
  const slideEls = slides
    .map((sl, i) => {
      const isCover = i === 0 && sl.label === 'Cover';
      // Self-titling slides carry no header bar: a lone DIVIDER names itself
      // (the PART band is the title — a stale section heading above it reads
      // wrong), and an untitled prose statement needs no "Slide" label.
      const onlyDivider =
        sl.html.includes('"dvd') &&
        (sl.html.match(/section-block/g) ?? []).length === 1 &&
        !sl.html.includes('class="prose"');
      const untitled = sl.title === undefined && sl.label === 'Slide';
      let header = '';
      if (!isCover) {
        secNum += 1;
        const nn = String(secNum).padStart(2, '0');
        const heading = sl.title ?? sl.label;
        if (!onlyDivider && !untitled) {
          // Action title, then the line that supports it — both pinned in the
          // header at a fixed size, so neither scales with the exhibit.
          const sub =
            sl.lede !== undefined ? `<div class="slide-hd-sub">${esc(sl.lede)}</div>` : '';
          // Where we are in the deck. Only drawn once the deck actually has
          // parts (two or more `divider` bands) — on a deck without them the
          // strip would be a row of one, which says nothing.
          const tracker =
            parts.length >= 2
              ? `<div class="slide-track">` +
                parts
                  .map(
                    (p) =>
                      `<span class="slide-track-part${p === sl.part ? ' on' : ''}">${esc(p)}</span>`,
                  )
                  .join('') +
                `</div>`
              : '';
          // An exhibit's status tag ("Internal draft") takes the corner the
          // section label would hold.
          const corner =
            sl.tag !== undefined
              ? `<span class="slide-tag">${esc(sl.tag)}</span>`
              : `<span>${nn} · ${esc(sl.label)}</span>`;
          header =
            `<div class="slide-hd"><div class="slide-hd-l">${esc(heading)}${sub}</div>` +
            `<div class="slide-hd-r">${tracker}${corner}</div></div>`;
        }
      }
      const alignCls = sl.align === 'top' ? ' sl-top' : sl.align === 'bottom' ? ' sl-bottom' : '';
      const layoutCls = sl.layout === 'split' ? ' sl-split' : '';
      // Footer: the deck title, the exhibit's source, and the page number.
      // Provenance belongs here — under the exhibit it would scale away with
      // it, and a source line has to stay readable to be worth printing.
      const source =
        sl.source !== undefined ? `<span class="slide-ft-src">Source: ${esc(sl.source)}</span>` : '';
      const footer = isCover
        ? ''
        : `<div class="slide-ft"><span>${esc(title)}</span>${source}` +
          `<span>${i + 1} / ${slides.length}</span></div>`;
      // `{nobuild}`: the controller shows this slide whole, no step-through.
      const nobuild = sl.nobuild === true ? ' data-nobuild=""' : '';
      return `<div class="docskin slide${isCover ? ' slide-cover' : ''}"${nobuild}>${header}<div class="slide-content${alignCls}${layoutCls}"><div class="slide-inner">${sl.html}</div></div>${footer}</div>`;
    })
    .join('');

  const options = slides
    .map((sl, i) => {
      const n = String(i + 1).padStart(2, '0');
      // A divider-only slide is its own title card — list it by the band's
      // title (e.g. "Prompting well"), not the preceding section's heading.
      const dvdTitle = /class="dvd-title"[^>]*>([^<]+)</.exec(sl.html)?.[1];
      const label = dvdTitle ?? sl.title ?? sl.label;
      return `<option value="${i}">${n} · ${esc(label)}</option>`;
    })
    .join('');

  const nav =
    `<div class="deck-nav">` +
    `<button class="deck-btn" id="deck-prev" aria-label="Previous">‹</button>` +
    `<select class="deck-sel" id="deck-jump">${options}</select>` +
    `<span class="deck-counter"><b id="deck-cur">1</b> / ${slides.length}</span>` +
    `<button class="deck-btn" id="deck-next" aria-label="Next">›</button>` +
    `<span class="deck-live" id="deck-live" aria-live="polite" aria-atomic="true"></span>` +
    `</div>`;

  // Dark is the look; `colorScheme` stamps light or lets the OS choose, the
  // same way `renderDocument` does.
  const scheme = schemeMarkup(opts.colorScheme);
  return (
    `<!doctype html><html lang="en"${scheme.stamp}><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${esc(title)}</title>` +
    `<style>${css}</style>` +
    `<style>:root{${themeVars}}</style>` +
    scheme.style +
    `<style>${DECK_CSS}</style>` +
    `</head><body>` +
    defs + // shared SVG markers/filters at the root (always present, never display:none)
    `<div class="deck">${slideEls}</div>` +
    nav +
    `<script>${DECK_JS}</script>` +
    `</body></html>`
  );
}
