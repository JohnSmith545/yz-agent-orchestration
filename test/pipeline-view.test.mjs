// Tests for the pure part of public/pipeline-view.js: the inside of one diagram box (its name, the red mark
// for pushes outside QA, at most four ticket chips and a +N) and the graph signature that decides when the
// diagram is rebuilt rather than patched. Browser files in a vm with a bare window.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

import { pipelineGraph } from '../pipeline.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ctx = vm.createContext({ window: {} })
for (const f of ['pipeline-tickets.js', 'pipeline-details.js', 'pipeline-view.js']) vm.runInContext(fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8'), ctx)
const V = ctx.window.PipelineView
const node = { id: 'qa', kind: 'agent', label: 'QA', role: 'qa' }
const tk = (i, status = 'testing') => ({ id: `t${i}`, title: `Ticket ${i}`, stage: { node: 'qa', status, path: [] }, updatedAt: `2026-11-1${i}T10:00:00Z` })
const count = (html, re) => (html.match(re) || []).length

test('a box shows its name and one chip per ticket, up to four, then +N', () => {
  const six = V.nodeInner(node, { list: [1, 2, 3, 4, 5, 6].map(i => tk(i)) })
  assert.match(six, /<span class="pl-name">QA<\/span>/)
  assert.equal(count(six, /class="pl-chip[ "]/g), 4)
  assert.match(six, />\+2</)
  const two = V.nodeInner(node, { list: [tk(1), tk(2)] })
  assert.equal(count(two, /class="pl-chip[ "]/g), 2)
  assert.doesNotMatch(two, /pl-more/)
})

test('an empty box has no chip list at all', () => {
  assert.doesNotMatch(V.nodeInner(node, {}), /pl-chips/)
})

test('a push outside QA puts the red mark on the box, said in words for a screen reader too', () => {
  const html = V.nodeInner(node, { pushes: 2 })
  assert.match(html, /class="pl-mark" title="Pushed 2 times outside QA today"/)
  assert.match(html, /aria-label="QA, no tickets, Pushed 2 times outside QA today\. Show details\."/)
  assert.doesNotMatch(V.nodeInner(node, { pushes: 0 }), /pl-mark/)
})

test('the box name is a button, so the keyboard reaches every node', () => {
  assert.match(V.nodeInner(node, { list: [tk(1)] }), /^<button type="button" class="pl-node-head" aria-label="QA, 1 ticket\. Show details\.">/)
})

test('the graph signature changes with the graph, not with a fresh copy of the same one', () => {
  const a = pipelineGraph({ coordinator: 'Master', pipeline: { producers: ['Agent 1'] } })
  const b = pipelineGraph({ coordinator: 'Master', pipeline: { producers: ['Agent 1'] } })
  const c = pipelineGraph({ coordinator: 'Master', pipeline: { producers: ['Agent 1', 'Agent 2'] } })
  assert.equal(V.signature(a), V.signature(b))
  assert.notEqual(V.signature(a), V.signature(c))
})

// ═══ the role icon tile (the approved redesign): first in every box head, the box's role picks the icon ═══

const TILE = /^<button type="button" class="pl-node-head"[^>]*><span class="pl-node-tile" aria-hidden="true"><svg viewBox="0 0 24 24">(.*?)<\/svg><\/span><span class="pl-name">/

test('every box head starts with its role icon in a tile, hidden from screen readers (the name says it)', () => {
  const qa = V.nodeInner(node, {}).match(TILE)
  assert.ok(qa, 'the tile is the head first child, before the name')
  assert.match(qa[1], /m8\.4 12\.3 2\.5 2\.5 4\.8-5\.2/, 'QA has the tick in a circle')
  const req = V.nodeInner({ id: 'request', kind: 'start', label: 'Request', role: 'request' }, {}).match(TILE)
  assert.notEqual(req[1], qa[1], 'each role its own icon')
})

test('a role with no icon of its own, and a role that names an Object property, get the plain step dot', () => {
  const dot = '<circle cx="12" cy="12" r="3"/>'
  assert.equal(V.nodeInner({ id: 'x', kind: 'agent', label: 'X', role: 'reviewer' }, {}).match(TILE)[1], dot)
  assert.equal(V.nodeInner({ id: 'y', kind: 'agent', label: 'Y' }, {}).match(TILE)[1], dot)
  // a saved orchestration (the bank page) is drawn with this view: its roles must never reach Object.prototype
  assert.equal(V.nodeInner({ id: 'z', kind: 'agent', label: 'Z', role: 'constructor' }, {}).match(TILE)[1], dot)
})

test('the Human task and Output boxes draw their own inside, and still get their tile', () => {
  const c = vm.createContext({ window: {} })
  for (const f of ['pipeline-tickets.js', 'pipeline-details.js', 'pipeline-human.js', 'pipeline-output.js', 'pipeline-view.js']) vm.runInContext(fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8'), c)
  const W = c.window.PipelineView
  const human = W.nodeInner({ id: 'human', kind: 'step', label: 'Human task', role: 'human' }, { counts: { ask: 2 } })
  assert.match(human, TILE)
  assert.match(human, /class="pl-human-count/, 'drawn by pipeline-human.js')
  const out = W.nodeInner({ id: 'outcome', kind: 'end', label: 'Output', role: 'outcome' }, { outputs: { counts: { waiting: 1 } } })
  assert.match(out, TILE)
  assert.match(out, /class="pl-out-count/, 'drawn by pipeline-output.js')
  assert.equal((out.match(/pl-node-tile/g) || []).length, 1, 'one tile, in the head only')
})

// ═══ final fix wave (2026-12-01): line colours and the design's two colour details. Colour only: no size or place ═══

const css = () => fs.readFileSync(path.join(HERE, '..', 'public', 'pipeline.css'), 'utf8')

// Regression: every .pl-line wore --line-dim, so the lines read fainter than their own arrow heads (--pl-edge).
test('the lines take the arrow head colour; only the rework loops are drawn in the quieter line-dim', () => {
  assert.match(css(), /^\.pl-line \{[^}]*stroke: var\(--pl-edge\)/m)
  assert.doesNotMatch(css(), /^\.pl-line \{[^}]*stroke: var\(--line-dim\)/m)
  assert.match(css(), /\.k-rework \.pl-line \{ stroke: var\(--line-dim\); \}/)
  // the selected path still lifts every line to the accent: its rule comes after both
  assert.ok(css().indexOf('.pl-edge.on .pl-line') > css().indexOf('.k-rework .pl-line'))
})

test('an edge label that says failed is marked, and drawn in --bad; the selected path still turns it to the accent', () => {
  const at = { x: 10, y: 20, anchor: 'middle', edges: [3] }
  assert.match(V.labelSvg({ ...at, text: 'failed' }), /^<text class="pl-elabel is-bad" /)
  for (const text of ['passed', 'redo', 'no code changes', 'own changes']) assert.match(V.labelSvg({ ...at, text }), /^<text class="pl-elabel" /, text)
  assert.match(css(), /\.pl-elabel\.is-bad \{ fill: var\(--bad\); \}/)
  assert.ok(css().indexOf('.pl-elabel.is-bad') < css().indexOf('.pl-elabel.on {'), 'the accent comes after, so it wins on the path')
})

test('a busy agent box shows a small green dot in its head; the box size does not change', () => {
  // pipeline-view.js marks a box with tickets on it busy (update); the dot is CSS only, inside the 36 px head
  assert.match(fs.readFileSync(path.join(HERE, '..', 'public', 'pipeline-view.js'), 'utf8'), /classList\.toggle\('busy'/)
  const rule = css().match(/\.pl-node\.n-agent\.busy \.pl-node-head::after \{([^}]*)\}/)
  assert.ok(rule, 'a dot rule for a busy agent box')
  assert.match(rule[1], /background: var\(--ok\)/)
  assert.match(rule[1], /width: 7px; height: 7px;/)
  assert.match(rule[1], /border-radius: 50%/)
})
