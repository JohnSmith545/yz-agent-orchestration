// test/flow-stepper.test.mjs
// The selected ticket as a stepper in the Agents panel, under its head and above the list (flow-stepper.js): done
// steps get a filled check, the current one a spinner (a still ring when blocked or failed), the ones still to come a
// dashed circle, a skipped one a muted word.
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

// the fixture with its current step (Security) at another status
const atStatus = status => ({ ...TICKET, progress: TICKET.progress.map(p => (p.state === 'current' ? { ...p, status } : p)) })

test('head line: a dropped or done ticket says so; an open one shows its current step only', () => {
  const dropped = {
    id: 'x', title: 'Dropped one', type: 'build', status: 'dropped',
    progress: [
      { node: 'request', label: 'Request', role: 'request', state: 'done', visits: 1 },
      { node: 'master', label: 'Master', role: 'coordinator', state: 'done', visits: 1 },
      { node: 'p1', label: 'Agent 1', role: 'producer', state: 'skipped', visits: 0 },
      { node: 'outcome', label: 'Output', role: 'outcome', state: 'skipped', visits: 0 },
    ],
  }
  assert.match(S.html(dropped), /<span>build · dropped<\/span>/)
  assert.match(S.html({ ...dropped, status: 'done', progress: dropped.progress.map(p => ({ ...p, state: 'done' })) }), /<span>build · done<\/span>/)
  assert.match(S.html({ ...TICKET, status: 'open' }), /<span>build · Security<\/span>/)
  assert.match(S.html({ ...atStatus('blocked'), status: 'blocked' }), /<span>build · Security<\/span>/, 'the step says blocked already')
})

// Regression (browser check D1, real data, 2026-11-30): /api/pipeline gave a flow status done while its Security step
// was still current, and the head read build · Security · done. The ended word shows only when no step is current.
test('head line: a ticket said to be done or dropped while a step is still current never says done or dropped', () => {
  for (const status of ['done', 'dropped']) {
    const html = S.html({ ...TICKET, status })
    assert.match(html, /<span>build · Security<\/span>/, status)
    assert.doesNotMatch(html, new RegExp(`· ${status}<`), status)
  }
})

// ═══ a step that has stopped ═══

test('a blocked or failed step stands still: a full ring in the warn or bad colour, read out as its status', () => {
  for (const status of ['blocked', 'failed']) {
    const html = S.html(atStatus(status))
    assert.doesNotMatch(html, /fs-spin/, status)
    assert.doesNotMatch(html, /aria-label="in progress"/, status)
    assert.match(html, new RegExp(`<svg class="fs-stop fs-${status}" viewBox="0 0 20 20" role="img" aria-label="${status}"><circle`), status)
  }
  const css = read('pipeline.css')
  assert.match(css, /\.fs-stop\.fs-blocked circle \{[^}]*stroke: var\(--warn\)/)
  assert.match(css, /\.fs-stop\.fs-failed circle \{[^}]*stroke: var\(--bad\)/)
})

test('waiting and every other status keep the spinner (the design shows Security turning while it waits)', () => {
  for (const status of ['waiting', 'reviewing', 'testing', 'working', 'rework', 'pending', undefined]) {
    const html = S.html(atStatus(status))
    assert.match(html, /class="fs-spin"[^>]*aria-label="in progress"/, String(status))
    assert.doesNotMatch(html, /fs-stop/, String(status))
  }
})

// ═══ screen readers ═══

test('screen readers: the current step is aria-current, the list keeps its role, no word is read twice', () => {
  const html = S.html(TICKET)
  assert.match(html, /<ol class="fs-steps" role="list">/, 'list-style none drops the list role in Safari')
  assert.equal((html.match(/aria-current="step"/g) || []).length, 1)
  assert.match(html, /<li class="fs-step s-current" aria-current="step">/)
  // skipped: the note says it, so the faded ring says nothing
  assert.doesNotMatch(html, /aria-label="skipped"/)
  assert.match(html, /<svg class="fs-wait fs-skip" viewBox="0 0 20 20" aria-hidden="true">/)
  assert.match(html, /<span class="fs-note">skipped<\/span>/)
  // blocked: the ring says it, so the same word in the note is not read again
  assert.match(S.html(atStatus('blocked')), /<span class="fs-note" aria-hidden="true">blocked<\/span>/)
  // waiting: the ring says in progress and the note says waiting, both read
  assert.match(html, /<span class="fs-note">waiting<\/span>/)
})

// ═══ paint: a stub panel body that holds children, enough for after, prepend, replaceWith and remove ═══

// the panel body as pipeline-panel.js builds it: its head (switch and close), Show archived, the log chips, the list
const BODY = ['pl-panel-head', 'pl-arch', 'lg-chips-box', 'pl-panel-list']

function stubHost(classes = BODY) {
  const kids = classes.map(cls => ({ cls }))
  const at = el => kids.indexOf(el)
  for (const k of kids) k.after = el => kids.splice(at(k) + 1, 0, el)
  const find = cls => kids.find(k => k.cls === cls) || null
  const host = { kids, querySelector: sel => (sel === ':scope > .fs-box' ? find('fs-box') : sel === ':scope > .pl-panel-head' ? find('pl-panel-head') : null), prepend: el => kids.unshift(el) }
  const node = h => ({ cls: 'fs-box', html: h, replaceWith(n) { kids[at(this)] = n }, remove() { kids.splice(at(this), 1) } })
  const doc = { createElement: () => ({ set innerHTML(h) { this.firstElementChild = node(h) } }) }
  return { host, doc }
}

function stepperWith(doc) {
  const c = vm.createContext({ window: {}, document: doc })
  vm.runInContext(read('flow-stepper.js'), c)
  return c.window.FlowStepper
}

test('paint: right under the panel head and above the list, kept there on the next paint, gone with no ticket', () => {
  const { host, doc } = stubHost()
  const P = stepperWith(doc)
  P.paint(host, TICKET)
  assert.deepEqual(host.kids.map(k => k.cls), ['pl-panel-head', 'fs-box', 'pl-arch', 'lg-chips-box', 'pl-panel-list'])
  P.paint(host, { ...TICKET, title: 'Second' })
  assert.deepEqual(host.kids.map(k => k.cls), ['pl-panel-head', 'fs-box', 'pl-arch', 'lg-chips-box', 'pl-panel-list'])
  assert.match(host.kids[1].html, /Second/)
  P.paint(host, null)
  assert.deepEqual(host.kids.map(k => k.cls), BODY)
  assert.doesNotThrow(() => P.paint(null, TICKET))
})

test('paint: a host with no panel head gets the stepper first', () => {
  const { host, doc } = stubHost(['pl-panel-list'])
  stepperWith(doc).paint(host, TICKET)
  assert.deepEqual(host.kids.map(k => k.cls), ['fs-box', 'pl-panel-list'])
})

test('paint: the same stepper again leaves the box alone, so the spinner keeps turning and a reader keeps its place', () => {
  const { host, doc } = stubHost()
  const P = stepperWith(doc)
  P.paint(host, TICKET)
  const first = host.kids[1]
  P.paint(host, { ...TICKET })
  assert.equal(host.kids[1], first, 'the same box, not a rebuilt one')
  P.paint(host, { ...TICKET, title: 'Changed' })
  assert.notEqual(host.kids[1], first)
  assert.match(host.kids[1].html, /Changed/)
  assert.deepEqual(host.kids.map(k => k.cls), ['pl-panel-head', 'fs-box', 'pl-arch', 'lg-chips-box', 'pl-panel-list'])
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
