// The cursor spotlight (glow.js): one delegated listener, coordinates as CSS variables, off for reduced motion,
// and the restyle using tokens only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')

test('glow.js listens once on the document and writes --gx and --gy', () => {
  const js = read('glow.js')
  assert.match(js, /addEventListener\('pointermove'/)
  assert.match(js, /--gx/)
  assert.match(js, /--gy/)
  assert.match(js, /prefers-reduced-motion: reduce/)
})

test('the spotlight is drawn from tokens, and nothing in the restyled sheets is a raw hex colour', () => {
  const css = read('styles.css')
  assert.match(css, /\[data-glow\]\.glowing::before[^}]*var\(--spot\)/s)
  for (const f of ['pipeline.css', 'human.css', 'brief.css', 'evaluation.css']) {
    assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b/, `${f} has a raw hex colour`)
  }
})

test('nodes get the card radius and an icon tile in their head', () => {
  const css = read('pipeline.css')
  assert.match(css, /\.pl-node\s*\{[^}]*border-radius:\s*12px/)
  assert.match(css, /\.pl-node-tile\s*\{/)
})

// ═══ glow.js in a vm: a fake document that keeps its listeners, and cards that record what was set on them ═══

function card(left = 100, top = 50) {
  const props = {}
  const classes = new Set()
  return {
    props, classes,
    style: { setProperty: (k, v) => { props[k] = v } },
    classList: { add: c => classes.add(c), remove: c => classes.delete(c) },
    getBoundingClientRect: () => ({ left, top, width: 300, height: 200 }),
  }
}

function load({ reduce = false } = {}) {
  const on = {}
  const opts = {}
  const document = { addEventListener: (type, fn, o) => { (on[type] ||= []).push(fn); opts[type] = o } }
  const mq = { matches: reduce }
  const ctx = vm.createContext({ window: { document, matchMedia: q => (q === '(prefers-reduced-motion: reduce)' ? mq : { matches: false }) } })
  vm.runInContext(read('glow.js'), ctx)
  // a pointer event whose target sits inside `over` (or on no card at all)
  const move = (over, x, y, pointerType = 'mouse') => on.pointermove.forEach(fn => fn({ target: { closest: s => (s === '[data-glow]' ? over : null) }, clientX: x, clientY: y, pointerType }))
  const leave = () => on.pointerout.forEach(fn => fn({ relatedTarget: null })) // out of the window
  return { on, opts, mq, move, leave, Glow: ctx.window.Glow }
}

test('glow.js starts itself on the document with ONE passive pointermove listener', () => {
  const g = load()
  assert.equal(g.on.pointermove.length, 1)
  assert.equal(g.opts.pointermove?.passive, true, 'it never blocks scrolling')
  assert.equal(g.on.pointerout.length, 1)
  assert.equal(typeof g.Glow.start, 'function')
})

test('the card under the pointer gets the pointer position inside it, whole pixels, and the glowing class', () => {
  const g = load()
  const c = card(100, 50)
  g.move(c, 160.6, 90.2)
  assert.equal(c.props['--gx'], '61px')
  assert.equal(c.props['--gy'], '40px')
  assert.ok(c.classes.has('glowing'))
})

test('moving to another card puts the light out on the first; moving off every card puts it out', () => {
  const g = load()
  const a = card()
  const b = card(500, 50)
  g.move(a, 120, 60)
  g.move(b, 520, 60)
  assert.ok(!a.classes.has('glowing'), 'only one card lit at a time')
  assert.ok(b.classes.has('glowing'))
  g.move(null, 10, 10)
  assert.ok(!b.classes.has('glowing'))
})

test('the pointer leaving the page puts the light out', () => {
  const g = load()
  const a = card()
  g.move(a, 120, 60)
  g.leave()
  assert.ok(!a.classes.has('glowing'))
})

test('reduced motion: no light at all, and a light already on goes out when the setting changes', () => {
  const calm = load({ reduce: true })
  const a = card()
  calm.move(a, 120, 60)
  assert.ok(!a.classes.has('glowing'))
  assert.equal(a.props['--gx'], undefined, 'nothing is tracked')
  const g = load()
  const b = card()
  g.move(b, 120, 60)
  g.mq.matches = true // the user turns reduced motion on while the page is open
  g.move(b, 130, 70)
  assert.ok(!b.classes.has('glowing'))
})

test('a touch never lights a card (there is no hover on touch)', () => {
  const g = load()
  const a = card()
  g.move(a, 120, 60, 'touch')
  assert.ok(!a.classes.has('glowing'))
})

test('index.html loads glow.js and npm run check covers it', () => {
  assert.match(read('index.html'), /<script src="glow\.js"><\/script>/)
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'))
  assert.ok(pkg.checkList.endsWith('&& node --check public/glow.js'))
})

// ═══ the restyle: the selected node, the active rail link and the Human review card ═══

test('the selected node and its path are in the accent', () => {
  const css = read('pipeline.css')
  assert.match(css, /\.pl-node\.sel\s*\{[^}]*border-color:\s*var\(--accent\)[^}]*box-shadow:\s*0 0 0 3px var\(--accent-soft\)/)
  assert.match(css, /\.pl-edge\.on \.pl-line\s*\{[^}]*stroke:\s*var\(--accent\)/)
  assert.match(css, /\.pl-edge\.on \.pl-head\s*\{[^}]*fill:\s*var\(--accent\)/)
  // the tile fits inside the head: the head keeps its 36 px (pipeline-layout.js HEAD_H), the tile is 22
  assert.match(css, /\.pl-node-head\s*\{[^}]*height:\s*36px/)
  assert.match(css, /\.pl-node-tile\s*\{[^}]*width:\s*22px;\s*height:\s*22px/)
})

test('the active rail link: an accent tint and the ink colour, nothing else about it changes', () => {
  const css = read('shell.css')
  assert.match(css, /\.rail-item\[aria-current="page"\] \{ color: var\(--ink\); \}/)
  assert.match(css, /\.rail-item\[aria-current="page"\] \.rail-icon \{ background: var\(--accent-soft\); \}/)
})

test('Human review is a card, its filter chips a segmented control like the Evaluation margins', () => {
  const css = read('human.css')
  const box = css.match(/\.hr-box \{([^}]*)\}/)[1]
  assert.match(box, /border-radius:\s*var\(--radius-card\)/)
  assert.match(box, /border:\s*1px solid var\(--line\)/)
  assert.match(box, /background:\s*var\(--surface\)/)
  assert.match(css, /\.hr-chips\s*\{[^}]*background:\s*var\(--inset\)/)
  assert.match(css, /\.hr-chips button\[aria-pressed="true"\]\s*\{[^}]*background:\s*var\(--surface\)/)
})

test('a box too narrow for the tile and its name drops the tile, so no name ever loses letters to it', () => {
  const css = read('pipeline.css')
  // each box is its own size container; under 124 px inside (Human task, 75 px, plus the tile, gap and padding)
  assert.match(css, /\.pl-node\s*\{[^}]*container-type:\s*inline-size/)
  assert.match(css, /@container \(width < 124px\) \{ \.pl-node-tile \{ display: none; \} \}/)
})

// ═══ final fix wave (2026-12-01) ═══

// Regression: pointerleave never fires on document, so a card stayed lit when the pointer left the window from it.
test('the pointer leaving the window (pointerout with no relatedTarget) puts the light out; moving between elements does not', () => {
  const g = load()
  assert.equal(g.on.pointerleave, undefined, 'no pointerleave on the document: it never fires there')
  assert.equal(g.on.pointerout?.length, 1)
  const a = card()
  g.move(a, 120, 60)
  g.on.pointerout.forEach(fn => fn({ relatedTarget: {} }))
  assert.ok(a.classes.has('glowing'), 'onto another element inside the page: the light stays')
  g.on.pointerout.forEach(fn => fn({ relatedTarget: null }))
  assert.ok(!a.classes.has('glowing'), 'out of the window: the light goes out')
})

test('Glow.start() with no root listens on the document, as its header says', () => {
  const g = load()
  g.Glow.start()
  assert.equal(g.on.pointermove.length, 2)
})
