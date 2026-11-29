// test/flow-stepper.test.mjs
// The selected ticket as a stepper at the top of the Agents panel (flow-stepper.js): done steps get a filled check,
// the current one a spinner, the ones still to come a dashed circle, a skipped one a muted word.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
vm.runInContext(read('flow-stepper.js'), ctx)
const S = ctx.window.FlowStepper
const plain = v => JSON.parse(JSON.stringify(v))

const TICKET = {
  id: 'qa-gate', title: 'QA gate before every push', type: 'build',
  progress: [
    { node: 'request', label: 'Request', role: 'start', state: 'done', visits: 1 },
    { node: 'master', label: 'Master', role: 'coordinator', state: 'done', visits: 1 },
    { node: 'p1', label: 'Agent 1', role: 'producer', state: 'done', visits: 2 },
    { node: 'qa', label: 'QA', role: 'qa', state: 'done', visits: 1 },
    { node: 'human', label: 'Human', role: 'human', state: 'skipped', visits: 0 },
    { node: 'sec', label: 'Security', role: 'security', state: 'current', visits: 1, status: 'waiting' },
    { node: 'push', label: 'Push', role: 'push', state: 'upcoming', visits: 0 },
    { node: 'outcome', label: 'Output', role: 'end', state: 'upcoming', visits: 0 },
  ],
}

test('steps: one per progress entry, with its state and a short note', () => {
  const s = plain(S.steps(TICKET))
  assert.deepEqual(s.map(x => [x.name, x.state, x.note]), [
    ['Request', 'done', ''],
    ['Master', 'done', ''],
    ['Agent 1', 'done', '2 rounds'],
    ['QA', 'done', 'passed'],
    ['Human', 'skipped', 'skipped'],
    ['Security', 'current', 'waiting'],
    ['Push', 'upcoming', ''],
    ['Output', 'upcoming', ''],
  ])
})

test('no ticket or no progress: no stepper', () => {
  assert.equal(S.html(null), '')
  assert.equal(S.html({ id: 'x', progress: [] }), '')
})

test('html: the header card with the title, a check, a spinner and dashed circles, escaped', () => {
  const html = S.html({ ...TICKET, title: 'A <b> title' })
  assert.ok(html.includes('A &lt;b&gt; title'))
  assert.equal((html.match(/aria-label="done"/g) || []).length, 4)
  assert.equal((html.match(/aria-label="in progress"/g) || []).length, 1)
  assert.equal((html.match(/aria-label="not started"/g) || []).length, 2)
  assert.match(html, /class="fs-spin"/)
})

test('reduced motion stops the spinner', () => {
  assert.match(read('pipeline.css'), /prefers-reduced-motion: reduce\)[^}]*\{[^}]*\.fs-spin[^}]*animation:\s*none/s)
})

// ═══ the head line: build or ask, then the step it is on ═══

test('head line: the route type from /api/pipeline (route.type) and the current step; none when neither', () => {
  assert.match(S.html({ ...TICKET, type: undefined, route: { type: 'ask' } }), /<span>ask · Security<\/span>/)
  const done = { id: 'd', title: 'Done one', progress: TICKET.progress.map(p => ({ ...p, state: 'done' })) }
  assert.match(S.html(done), /<b>Done one<\/b><\/span>/, 'no empty line under the title')
})

// ═══ paint: a stub host that holds children, enough for prepend, replaceWith and remove ═══

function stubHost() {
  const kids = [{ cls: 'pl-panel-head' }, { cls: 'pl-panel-list' }]
  const host = { kids, querySelector: sel => (sel === ':scope > .fs-box' ? kids.find(k => k.cls === 'fs-box') || null : null), prepend: el => kids.unshift(el) }
  const node = h => ({ cls: 'fs-box', html: h, replaceWith(n) { kids[kids.indexOf(this)] = n }, remove() { kids.splice(kids.indexOf(this), 1) } })
  const doc = { createElement: () => ({ set innerHTML(h) { this.firstElementChild = node(h) } }) }
  return { host, doc }
}

test('paint: first in the host, replaced (not added again) on the next paint, gone with no ticket', () => {
  const { host, doc } = stubHost()
  const c = vm.createContext({ window: {}, document: doc })
  vm.runInContext(read('flow-stepper.js'), c)
  const P = c.window.FlowStepper
  P.paint(host, TICKET)
  assert.deepEqual(host.kids.map(k => k.cls), ['fs-box', 'pl-panel-head', 'pl-panel-list'])
  P.paint(host, { ...TICKET, title: 'Second' })
  assert.deepEqual(host.kids.map(k => k.cls), ['fs-box', 'pl-panel-head', 'pl-panel-list'])
  assert.match(host.kids[0].html, /Second/)
  P.paint(host, null)
  assert.deepEqual(host.kids.map(k => k.cls), ['pl-panel-head', 'pl-panel-list'])
  assert.doesNotThrow(() => P.paint(null, TICKET))
})

// ═══ wiring and the look ═══

test('the Agents page paints it on every render, after the panel, inside the panel body', () => {
  const js = read('agents-page.js')
  const at = js.indexOf('panel.update(pipeline, selTicket, steps)')
  const paint = js.indexOf("FlowStepper?.paint(document.getElementById('plPanelBody'), ticket)")
  assert.ok(at > 0 && paint > at, 'painted right after the panel updates')
})

test('wired in: the script before pipeline-panel.js, and npm run check', () => {
  const html = read('index.html')
  const at = s => html.indexOf(`<script src="${s}"></script>`)
  assert.ok(at('flow-stepper.js') > 0 && at('flow-stepper.js') < at('pipeline-panel.js'))
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'))
  assert.ok(pkg.checkList.includes('node --check public/flow-stepper.js && node --check public/pipeline-panel.js'))
})

test('pipeline.css: the icon tile at the design size, colour tokens only in the stepper rules', () => {
  const css = read('pipeline.css')
  const block = css.slice(css.indexOf('/* ─── the selected ticket as a stepper'))
  assert.ok(block.length > 100, 'the stepper rules are there')
  assert.match(block, /\.fs-tile \{[^}]*width: 38px; height: 38px;[^}]*border-radius: 10px;[^}]*border: 1px solid var\(--line-hi\)/)
  assert.match(block, /\.fs-tile svg \{[^}]*width: 18px; height: 18px;[^}]*stroke-width: 1\.7/)
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
})
