// test/evaluation-page.test.mjs
// The Evaluation page (#/evaluation): its rail link with the flask icon in the Quality group, its view in the shell,
// and the full Pipeline score, time and tokens strips living there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const FLASK = ['M10 3h4', 'M10.5 3v5.4a6.6 6.6 0 1 0 3 0V3', 'M6.2 14.5h11.6', 'M10.2 17.6h.01', 'M13.4 16.8h.01']

function withShell() {
  const window = {}
  const ctx = { window, console: { warn: () => {} } }
  vm.runInNewContext(read('rail-groups.js'), ctx)
  vm.runInNewContext(read('shell.js'), ctx)
  return { R: window.RailGroups, Shell: window.Shell }
}

test('Evaluation has one rail link, in Quality after Learn, drawn as a flask', () => {
  const { R } = withShell()
  const quality = R.groups().find(g => g.id === 'quality')
  const views = quality.entries.map(e => e.view)
  assert.equal(views.at(-1), 'evaluation')
  assert.equal(views[views.indexOf('evaluation') - 1], 'learn')
  const link = R.linkFor('evaluation')
  assert.equal(link.href, '#/evaluation')
  assert.equal(link.label, 'Evaluation')
  for (const d of FLASK) assert.ok(link.icon.includes(`d="${d}"`), `flask path ${d}`)
})

test('the shell routes #/evaluation', () => {
  const { Shell } = withShell()
  assert.ok(Shell.views.includes('evaluation'))
})

test('the page has its section, its stylesheet and its script', () => {
  const html = read('index.html')
  assert.match(html, /<section id="evaluationView" aria-label="Evaluation" hidden><\/section>/)
  assert.match(html, /<link rel="stylesheet" href="evaluation.css">/)
  assert.ok(html.indexOf('evaluation-page.js') > html.indexOf('token-strip.js'), 'after the strips it mounts')
})

test('the Evaluation page mounts the three full strips', () => {
  const js = read('evaluation-page.js')
  assert.match(js, /ScoreStrip\?*\.create\(/)
  assert.match(js, /TimeStrip\?*\.create\(/)
  assert.match(js, /TokenStrip\?*\.create\(/)
})

/** evaluation-page.js in a vm with stub strips, a stub section, the header Refresh button and countable timers. */
function page({ need = false, keep = false } = {}) {
  const made = []
  const refreshed = []
  const strip = name => ({ create: el => (made.push([name, el.sel]), { refresh: () => refreshed.push(name) }) })
  const scrolled = []
  const section = { innerHTML: '', querySelector: sel => ({ sel, scrollIntoView: o => scrolled.push([sel, o]) }), heard: {}, addEventListener: (type, fn) => (section.heard[type] = fn) }
  const timers = { live: new Set(), next: 1 }
  const refreshButton = { clicks: [], addEventListener: (type, fn) => type === 'click' && refreshButton.clicks.push(fn), click: () => refreshButton.clicks.forEach(fn => fn()) }
  const gone = []
  const window = { ScoreStrip: strip('score'), TimeStrip: strip('time'), TokenStrip: strip('tokens'), Shell: { go: hash => gone.push(hash) } }
  if (need) window.EvalNeed = strip('need')
  // ScrollKeep (scroll-keep.js): records what it was asked to keep in view, and each stop()
  const kept = []
  const stops = []
  if (keep) window.ScrollKeep = { to: find => (kept.push(find()?.sel), () => stops.push(kept.length)) }
  const els = { evaluationView: section, refresh: refreshButton }
  vm.runInNewContext(read('evaluation-page.js'), {
    window,
    document: { getElementById: id => els[id] ?? null },
    setInterval: () => (timers.live.add(timers.next), timers.next++),
    clearInterval: id => timers.live.delete(id),
  })
  return { P: window.EvaluationPage, made, refreshed, section, timers, refreshButton, gone, scrolled, kept, stops }
}

test('the page header is the flask tile and a sentence, with no h1 of its own: the shell header holds the one h1', () => {
  const { P, section } = page()
  P.open({})
  assert.doesNotMatch(section.innerHTML, /<h1\b/i)
  assert.match(section.innerHTML, /<span class="ev-tile" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10 3h4"\/>/)
  assert.match(section.innerHTML, /<p class="ev-sub">How well the pipeline works, and how far the numbers can be trusted yet<\/p>/)
})

test('open mounts the strips once into their slots and refreshes them on a timer; close stops the timer', () => {
  const { P, made, refreshed, section, timers } = page()
  P.open({})
  assert.deepEqual(made, [['score', '#evScore'], ['time', '#evTime'], ['tokens', '#evTokens']], 'EvalNeed absent: skipped, the three strips mounted')
  for (const id of ['evNeed', 'evScore', 'evTime', 'evTokens']) assert.match(section.innerHTML, new RegExp(`id="${id}"`))
  assert.deepEqual(refreshed, ['score', 'time', 'tokens'])
  assert.equal(timers.live.size, 1)
  P.open({})
  assert.equal(made.length, 3, 'a second open does not mount again')
  assert.equal(refreshed.length, 6, 'but it refreshes again')
  assert.equal(timers.live.size, 1, 'one timer, never two')
  P.close()
  assert.equal(timers.live.size, 0)
})

test('Outputs still needed mounts first, into #evNeed, and refreshes with the strips', () => {
  const { P, made, refreshed } = page({ need: true })
  P.open({})
  assert.deepEqual(made[0], ['need', '#evNeed'])
  assert.deepEqual(refreshed, ['need', 'score', 'time', 'tokens'])
})

test('the header Refresh refreshes every part, but only while the Evaluation page shows', () => {
  const { P, refreshed, refreshButton } = page({ need: true })
  refreshButton.click()
  assert.deepEqual(refreshed, [], 'never opened: nothing to refresh')
  P.open({})
  refreshed.length = 0
  refreshButton.click()
  assert.deepEqual(refreshed, ['need', 'score', 'time', 'tokens'])
  P.close()
  refreshed.length = 0
  refreshButton.click()
  assert.deepEqual(refreshed, [], 'another page shows: Refresh leaves these alone')
  P.open({})
  refreshed.length = 0
  refreshButton.click()
  assert.deepEqual(refreshed, ['need', 'score', 'time', 'tokens'], 'back on the page: once per click, never twice')
  assert.equal(refreshButton.clicks.length, 1, 'wired once, however often the page opens')
})

// The scorecard's See these in the log (score-strip.js) sends `pipeline-log`; the Log it means is in the Agents page
// panel. Before Task 5 the Agents copy of the strip sat inside that page and the panel heard it there; now the strip is
// only here, so the page takes the click to #/agents?log=<filter>, where the panel opens on it (pipeline-panel.js).
test('See these in the log goes to the Agents page with that filter for the panel Log', () => {
  const { P, section, gone } = page()
  P.open({})
  assert.equal(typeof section.heard['pipeline-log'], 'function', 'the page listens for it')
  section.heard['pipeline-log']({ detail: { filter: 'missed' } })
  section.heard['pipeline-log']({ detail: { filter: 'a b&c' } })
  section.heard['pipeline-log']({ detail: {} })
  assert.deepEqual(gone, ['#/agents?log=missed', '#/agents?log=a%20b%26c', '#/agents?log=all'])
})

// Regression (final review, 2026-12-01): the brief's Pipeline time and Pipeline tokens links both opened the top of
// this page, where neither strip is. #/evaluation?part=time (or tokens, or score) lands on that strip, through
// ScrollKeep (scroll-keep.js), which keeps it there while Outputs still needed, above it, draws and pushes it down.
test('?part=time, tokens or score keeps that strip in view through ScrollKeep; closing the page lets go', () => {
  for (const [part, sel] of [['time', '#evTime'], ['tokens', '#evTokens'], ['score', '#evScore']]) {
    const { P, kept, stops, scrolled } = page({ need: true, keep: true })
    P.open({ part })
    assert.deepEqual(kept, [sel], part)
    assert.deepEqual(scrolled, [], part + ': ScrollKeep does the scrolling')
    P.close()
    assert.deepEqual(stops, [1], part + ': a page left behind never pulls the window')
  }
})

test('a second open lets go of the first landing before it holds the next', () => {
  const { P, kept, stops } = page({ keep: true })
  P.open({ part: 'time' })
  P.open({ part: 'tokens' })
  assert.deepEqual(kept, ['#evTime', '#evTokens'])
  assert.deepEqual(stops, [1], 'the first stop() ran before the second landing was asked for')
  P.open({})
  assert.equal(stops.length, 2, 'an open with no part lets go too')
})

test('without ScrollKeep the strip is scrolled to once; no part, or one it does not know, scrolls nothing', () => {
  const { P, scrolled } = page()
  P.open({ part: 'time' })
  assert.deepEqual(scrolled.map(([at, o]) => [at, { ...o }]), [['#evTime', { block: 'start' }]])
  for (const q of [{}, { part: 'nope' }, { part: '__proto__' }, { part: 'toString' }]) {
    const one = page({ keep: true })
    one.P.open(q)
    assert.deepEqual(one.kept, [], JSON.stringify(q))
    assert.deepEqual(one.scrolled, [], JSON.stringify(q))
  }
})

test('the brief links route: #/evaluation?part=time opens Evaluation with that part, its rail link lit', () => {
  const { Shell } = withShell()
  for (const part of ['time', 'tokens']) {
    const r = Shell.resolve(`#/evaluation?part=${part}`)
    assert.equal(r.view, 'evaluation')
    assert.equal(r.params.query.part, part)
    assert.equal(r.redirect, null)
    assert.equal(Shell.railFor(r), 'evaluation')
  }
})
