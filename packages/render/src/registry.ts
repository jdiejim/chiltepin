/**
 * HTML renderer registry — mirrors the core block registry's exhaustiveness.
 *
 * Each block type maps to a function that takes its typed data and returns an
 * HTML string. The mapped type `{ [K in BlockType]: ... }` ensures omitting a
 * block type is a compile error — adding a new BlockType in core fails tsc here
 * until the renderer is added.
 */

import type { BlockDataMap, BlockType } from 'chiltepin-core';

import { renderCallout } from './blocks/callout.js';
import { renderErd } from './blocks/erd.js';
import { renderKanban } from './blocks/kanban.js';
import { renderMetaBlock } from './blocks/meta.js';
import { renderSequence } from './blocks/sequence.js';
import { renderTable } from './blocks/table.js';
import { renderTimeline } from './blocks/timeline.js';
import { renderUserStory } from './blocks/userstory.js';
import { renderProseBlock } from './blocks/prose.js';
import { renderGlossary } from './blocks/glossary.js';
import { renderProsCons } from './blocks/proscons.js';
import { renderCvt } from './blocks/cvt.js';
import { renderStats } from './blocks/stats.js';
import { renderCode } from './blocks/code.js';
import { renderAgenda } from './blocks/agenda.js';
import { renderTree } from './blocks/tree.js';
import { renderPyramid } from './blocks/pyramid.js';
import { renderFlow } from './blocks/flow.js';
import { renderState } from './blocks/state.js';
import { renderDfd } from './blocks/dfd.js';
import { renderJourney } from './blocks/journey.js';
import { renderGantt } from './blocks/gantt.js';
import { renderGraph } from './blocks/graph.js';
import { renderQuadrant } from './blocks/quadrant.js';
import { renderSwimlane } from './blocks/swimlane.js';
import { renderC4 } from './blocks/c4.js';
import { renderUml } from './blocks/uml.js';
import { renderFrontend } from './blocks/frontend.js';
import { renderCluster } from './blocks/cluster.js';
import { renderBlock } from './blocks/blockGraph.js';
import { renderFelogic } from './blocks/felogic.js';
import { renderWireframe } from './blocks/wireframe.js';
import { renderEndpoint } from './blocks/endpoint.js';
import { renderPullquote } from './blocks/pullquote.js';
import { renderLayers } from './blocks/layers.js';
import { renderMatrix } from './blocks/matrix.js';
import { renderAnatomy } from './blocks/anatomy.js';
import { renderComposition } from './blocks/composition.js';
import { renderDrivers } from './blocks/drivers.js';
import { renderOptions } from './blocks/options.js';
import { renderSpec } from './blocks/spec.js';
import { renderList } from './blocks/list.js';
import { renderStories } from './blocks/stories.js';
import { renderPattern } from './blocks/pattern.js';
import { renderGallery } from './blocks/gallery.js';
import { renderChart } from './blocks/chart.js';
import { renderFigure } from './blocks/figure.js';
import { renderSteps } from './blocks/steps.js';
import { renderFaq } from './blocks/faq.js';
import { renderEnvelope } from './blocks/envelope.js';
import { renderSlo } from './blocks/slo.js';
import { renderSwot } from './blocks/swot.js';
import { renderOkr } from './blocks/okr.js';
import { renderPersona } from './blocks/persona.js';
import { renderChangelog } from './blocks/changelog.js';
import { renderTeam } from './blocks/team.js';
import { renderHeatmap } from './blocks/heatmap.js';
import { renderScorecard } from './blocks/scorecard.js';
import { renderRisk } from './blocks/risk.js';
import { renderPalette } from './blocks/palette.js';
import { renderTypescale } from './blocks/typescale.js';
import { renderDodont } from './blocks/dodont.js';
import { renderInventory } from './blocks/inventory.js';
import { renderArray } from './blocks/array.js';
import { renderLinkedlist } from './blocks/linkedlist.js';
import { renderBintree } from './blocks/bintree.js';
import { renderHashmap } from './blocks/hashmap.js';
import { renderAgentloop } from './blocks/agentloop.js';
import { renderTrace } from './blocks/trace.js';
import { renderPrompt } from './blocks/prompt.js';
import { renderContext } from './blocks/context.js';
import { renderArchmap } from './blocks/archmap.js';
import { renderDivider } from './blocks/divider.js';
import { renderBignumber } from './blocks/bignumber.js';
import { renderTakeaways } from './blocks/takeaways.js';
import { renderStatustable } from './blocks/statustable.js';
import { renderCycle } from './blocks/cycle.js';
import { renderBenchmark } from './blocks/benchmark.js';
import { renderSankey } from './blocks/sankey.js';
import { renderGitgraph } from './blocks/gitgraph.js';
import { renderTreemap } from './blocks/treemap.js';
import { renderPacket } from './blocks/packet.js';
import { renderVenn } from './blocks/venn.js';
import { renderWardley } from './blocks/wardley.js';
import { renderHarvey } from './blocks/harvey.js';
import { renderScqa } from './blocks/scqa.js';
import { renderScenarios } from './blocks/scenarios.js';
import { renderFishbone } from './blocks/fishbone.js';
import { renderStorymap } from './blocks/storymap.js';
import { renderEventcontract } from './blocks/eventcontract.js';
import { renderSaga } from './blocks/saga.js';
import { renderSlopegraph } from './blocks/slopegraph.js';
import { renderSpans } from './blocks/spans.js';
import { renderRollout } from './blocks/rollout.js';
import { renderPerfbudget } from './blocks/perfbudget.js';
import { renderPercentiles } from './blocks/percentiles.js';
import { renderTiming } from './blocks/timing.js';
import { renderThreatmodel } from './blocks/threatmodel.js';
import { renderNeuralnet } from './blocks/neuralnet.js';
import { renderMindmap } from './blocks/mindmap.js';
import { renderUsecase } from './blocks/usecase.js';
import { renderPkg } from './blocks/pkg.js';
import { renderAudit } from './blocks/audit.js';
import { renderChecklist } from './blocks/checklist.js';
import { renderModelcard } from './blocks/modelcard.js';
import { renderChevrons } from './blocks/chevrons.js';
import { renderRoadmap } from './blocks/roadmap.js';
import { renderExhibit } from './blocks/exhibit.js';

/** Per-block HTML renderer signature. */
export type HtmlRenderer<K extends BlockType> = (data: BlockDataMap[K]) => string;

/** Mapped type — adding a {@link BlockType} without an entry fails tsc. */
export type HtmlRendererRegistry = { readonly [K in BlockType]: HtmlRenderer<K> };

/** The HTML renderer registry. `meta` is intentionally a no-op (cover is rendered separately). */
export const htmlRenderers: HtmlRendererRegistry = {
  meta: renderMetaBlock,
  callout: renderCallout,
  table: renderTable,
  sequence: renderSequence,
  erd: renderErd,
  userstory: renderUserStory,
  timeline: renderTimeline,
  kanban: renderKanban,
  prose: renderProseBlock,
  glossary: renderGlossary,
  proscons: renderProsCons,
  cvt: renderCvt,
  stats: renderStats,
  code: renderCode,
  agenda: renderAgenda,
  tree: renderTree,
  pyramid: renderPyramid,
  flow: renderFlow,
  state: renderState,
  dfd: renderDfd,
  journey: renderJourney,
  gantt: renderGantt,
  graph: renderGraph,
  quadrant: renderQuadrant,
  swimlane: renderSwimlane,
  c4: renderC4,
  uml: renderUml,
  frontend: renderFrontend,
  cluster: renderCluster,
  block: renderBlock,
  felogic: renderFelogic,
  wireframe: renderWireframe,
  endpoint: renderEndpoint,
  pullquote: renderPullquote,
  layers: renderLayers,
  matrix: renderMatrix,
  anatomy: renderAnatomy,
  composition: renderComposition,
  drivers: renderDrivers,
  options: renderOptions,
  spec: renderSpec,
  list: renderList,
  stories: renderStories,
  pattern: renderPattern,
  gallery: renderGallery,
  chart: renderChart,
  figure: renderFigure,
  steps: renderSteps,
  faq: renderFaq,
  envelope: renderEnvelope,
  slo: renderSlo,
  swot: renderSwot,
  okr: renderOkr,
  persona: renderPersona,
  changelog: renderChangelog,
  team: renderTeam,
  heatmap: renderHeatmap,
  scorecard: renderScorecard,
  risk: renderRisk,
  palette: renderPalette,
  typescale: renderTypescale,
  dodont: renderDodont,
  inventory: renderInventory,
  array: renderArray,
  linkedlist: renderLinkedlist,
  bintree: renderBintree,
  hashmap: renderHashmap,
  agentloop: renderAgentloop,
  trace: renderTrace,
  prompt: renderPrompt,
  context: renderContext,
  archmap: renderArchmap,
  divider: renderDivider,
  bignumber: renderBignumber,
  takeaways: renderTakeaways,
  statustable: renderStatustable,
  cycle: renderCycle,
  benchmark: renderBenchmark,
  sankey: renderSankey,
  gitgraph: renderGitgraph,
  treemap: renderTreemap,
  packet: renderPacket,
  venn: renderVenn,
  wardley: renderWardley,
  harvey: renderHarvey,
  scqa: renderScqa,
  scenarios: renderScenarios,
  fishbone: renderFishbone,
  storymap: renderStorymap,
  eventcontract: renderEventcontract,
  saga: renderSaga,
  slopegraph: renderSlopegraph,
  spans: renderSpans,
  rollout: renderRollout,
  perfbudget: renderPerfbudget,
  percentiles: renderPercentiles,
  timing: renderTiming,
  threatmodel: renderThreatmodel,
  neuralnet: renderNeuralnet,
  mindmap: renderMindmap,
  usecase: renderUsecase,
  pkg: renderPkg,
  audit: renderAudit,
  checklist: renderChecklist,
  modelcard: renderModelcard,
  chevrons: renderChevrons,
  roadmap: renderRoadmap,
  exhibit: renderExhibit,
};
