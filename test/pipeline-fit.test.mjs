// test/pipeline-fit.test.mjs
// The Agents diagram fits its box: never wider than the box (no sideways scroll), never enlarged past 1.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
vm.runInContext(read('pipeline-fit.js'), ctx)
const F = ctx.window.PipelineFit

test('a diagram narrower than its box keeps its size and is centred', () => {
  assert.deepEqual({ ...F.fit(800, 400, 1000) }, { scale: 1, left: 100, height: 400 })
})

test('a diagram wider than its box shrinks to the box width, height scaled with it', () => {
  const r = F.fit(1600, 600, 1000)
  assert.equal(r.scale, 0.625)
  assert.equal(r.left, 0)
  assert.equal(r.height, 375)
})

test('a zero or missing box width draws at full size rather than vanishing', () => {
  assert.deepEqual({ ...F.fit(800, 400, 0) }, { scale: 1, left: 0, height: 400 })
  assert.deepEqual({ ...F.fit(800, 400, undefined) }, { scale: 1, left: 0, height: 400 })
})

test('the box no longer scrolls sideways', () => {
  const css = read('pipeline.css')
  const wrap = css.match(/\.pl-wrap\s*\{([^}]*)\}/)[1]
  assert.doesNotMatch(wrap, /overflow-x:\s*auto/)
  assert.match(wrap, /overflow:\s*hidden/)
  assert.match(css, /\.pl-canvas\s*\{[^}]*transform-origin:\s*0 0/)
})

test('the box is not a scroll container at all: overflow clip, with hidden as the fallback', () => {
  // the browser counts a scaled canvas at its UNSCALED size for scrolling, so under overflow hidden the box could
  // still be scrolled: HumanReview.show() (#/agents?human) runs scrollIntoView, which left the top of the diagram
  // hidden at 380 px with no way to scroll it back. overflow clip makes the box impossible to scroll.
  const wrap = read('pipeline.css').match(/\.pl-wrap\s*\{([^}]*)\}/)[1]
  assert.match(wrap, /overflow:\s*hidden;\s*overflow:\s*clip/, 'clip after hidden, so it wins where supported')
})

test('the box keeps the spacing the diagram had: 4 px above, 8 px below', () => {
  assert.match(read('pipeline.css').match(/\.pl-wrap\s*\{([^}]*)\}/)[1], /padding:\s*4px 0 8px/)
})

test('the bank page diagram card (also a .pl-wrap) does not turn the sideways scroll back on', () => {
  // the browser counts a scaled canvas at its unscaled width for scrolling: overflow-x auto would show a scrollbar
  // over empty space, and the bar would cover the bottom of the diagram under the height draw() sets
  const bank = read('projects.css').match(/\.bk-diagram\s*\{([^}]*)\}/)[1]
  assert.doesNotMatch(bank, /overflow(-x)?\s*:\s*(auto|scroll)/)
})

test('draw() uses the fit', () => {
  assert.match(read('pipeline-view.js'), /PipelineFit\.fit\(/)
})

// ═══ draw() in a minimal stub DOM (as pipeline-view-readonly.test.mjs): the layout is a stub of a given size ═══

function el() {
  return { style: {}, dataset: {}, innerHTML: '', classList: { toggle() {} }, setAttribute() {}, addEventListener() {}, querySelector: () => el(), querySelectorAll: () => [] }
}

/** One PipelineView on a stub box; `frame` is the box's computed padding and border, `place` the Human review stub. */
function view({ lay, clientWidth = 1000, frame, place = () => {}, humanReview = false }) {
  const canvas = el()
  const box = { ...el(), clientWidth, querySelector: s => (s === '.pl-canvas' ? canvas : el()) }
  const widths = [] // the width each layout was asked for
  const observed = [] // [element, callback] per ResizeObserver.observe
  const window = {
    PipelineLayout: { layout: (g, o) => (widths.push(o.width), { dir: 'LR', nodes: [], edges: [], labels: [], ...lay }) },
    PipelineTickets: { byNode: () => ({}), chipRows: () => 0, labelsOf: () => ({}), chips: () => ({ shown: [], more: 0 }) },
    PipelineDetails: { pushes: () => 0 },
    HumanReview: { place },
    ResizeObserver: class { constructor(cb) { this.cb = cb } observe(t) { observed.push([t, this.cb]) } disconnect() {} },
    document: { addEventListener() {} },
    addEventListener() {},
  }
  if (frame) window.getComputedStyle = () => frame
  vm.runInNewContext(read('pipeline-fit.js'), { window })
  vm.runInNewContext(read('pipeline-view.js'), { window, ResizeObserver: window.ResizeObserver })
  window.PipelineView.create(box, { humanReview }).update({ graph: { nodes: [{ id: 'request', kind: 'start', label: 'Request', role: 'request' }], edges: [] } })
  const resize = target => observed.filter(([t]) => t === target).forEach(([, cb]) => cb())
  return { box, canvas, widths, resize }
}

test('draw() shrinks a canvas wider than its box from the top left corner, and the box takes the scaled height', () => {
  const { box, canvas } = view({ lay: { width: 1600, height: 600 }, clientWidth: 1000 })
  assert.equal(canvas.style.transform, 'scale(0.625)')
  assert.equal(canvas.style.marginLeft, '0px')
  assert.equal(box.style.height, '375px')
})

test('draw() centres a narrower canvas at its natural size', () => {
  const { box, canvas } = view({ lay: { width: 800, height: 400 }, clientWidth: 1000 })
  assert.equal(canvas.style.transform, '')
  assert.equal(canvas.style.marginLeft, '100px')
  assert.equal(box.style.height, '400px')
})

test('the Human review box under the diagram stays inside the box height: the canvas grows to hold it, the box follows', () => {
  const place = c => { c.style.height = '900px' } // human-review.js fit(): the layout height plus the box under it
  const { box } = view({ lay: { width: 1600, height: 600 }, clientWidth: 1000, place, humanReview: true })
  assert.equal(box.style.height, '563px') // 900 * 0.625, not the 375 of the layout alone
})

test('when the Human review box grows later (new rows on a poll), the box height follows the canvas', () => {
  const { box, canvas, resize } = view({ lay: { width: 1600, height: 600 }, clientWidth: 1000, humanReview: true })
  assert.equal(box.style.height, '375px')
  canvas.style.height = '1000px' // human-review.js fit() after paintBox(), with no draw()
  resize(canvas)
  assert.equal(box.style.height, '625px')
})

test('the Agents page box padding (4 px above, 8 px below) is in its height, so the scaled diagram is never cut off', () => {
  const frame = { paddingLeft: '0px', paddingRight: '0px', paddingTop: '4px', paddingBottom: '8px', borderTopWidth: '0px', borderBottomWidth: '0px' }
  const { box, canvas, widths } = view({ lay: { width: 1600, height: 600 }, clientWidth: 1000, frame })
  assert.equal(widths.at(-1), 1000) // no sideways padding: the full width
  assert.equal(canvas.style.transform, 'scale(0.625)')
  assert.equal(box.style.height, '387px') // 600 * 0.625 = 375, plus 4 + 8: styles.css sizes every box border-box
})

test('a box with padding and a border (the bank page card) fits inside them and keeps them in its height', () => {
  const frame = { paddingLeft: '12px', paddingRight: '12px', paddingTop: '12px', paddingBottom: '12px', borderTopWidth: '1px', borderBottomWidth: '1px' }
  const { box, canvas, widths } = view({ lay: { width: 800, height: 400 }, clientWidth: 1000, frame })
  assert.equal(widths.at(-1), 976) // laid out for the width inside the padding
  assert.equal(canvas.style.marginLeft, '88px') // centred in that width
  assert.equal(box.style.height, '426px') // 400 + 24 padding + 2 border: styles.css sizes every box border-box
})
