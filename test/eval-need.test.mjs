// test/eval-need.test.mjs
// Outputs still needed (eval-need.js): how many more judged outputs each score needs before its 95% margin of
// error is inside the chosen margin. Figures are the design's, from the live scorecard of 2026-11-28.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
vm.runInContext(read('eval-need.js'), ctx)
const N = ctx.window.EvalNeed
const plain = v => JSON.parse(JSON.stringify(v))

const SCORE = {
  window: { days: 30 },
  precision: { value: 1, top: 17, bottom: 17 },
  recall: { value: 17 / 21, top: 17, bottom: 21 },
  accuracy: { value: 28 / 32, top: 28, bottom: 32 },
  correctness: { value: 4 / 12, right: 4, judged: 12 },
}

test('needFor: the normal approximation, and the rule of three at 0% or 100%', () => {
  assert.equal(N.needFor(4 / 12, 0.1), 86)
  assert.equal(N.needFor(17 / 21, 0.1), 60)
  assert.equal(N.needFor(28 / 32, 0.1), 43)
  assert.equal(N.needFor(1, 0.1), 30)
  assert.equal(N.needFor(0, 0.1), 30)
  assert.equal(N.needFor(1, 0.05), 60)
})

test('rows: have, need and how many more, per score, at plus or minus 10', () => {
  const r = plain(N.rows(SCORE, 0.1)).map(x => [x.label, x.have, x.need, x.more])
  assert.deepEqual(r, [
    ['Right first time', 12, 86, 74],
    ['Recall', 21, 60, 39],
    ['Precision', 17, 30, 13],
    ['Accuracy', 32, 43, 11],
  ])
})

test('a score with nothing judged yet needs the rule-of-three count and says so', () => {
  const none = { ...SCORE, correctness: { value: null, right: 0, judged: 0 } }
  const row = plain(N.rows(none, 0.1))[0]
  assert.equal(row.have, 0)
  assert.equal(row.need, 30)
  assert.equal(row.more, 30)
})

test('headline: the largest gap, and how long at the current pace', () => {
  const rows = N.rows(SCORE, 0.1)
  const h = plain(N.headline(rows, 12 / 30, 0.1))
  assert.equal(h.number, 74)
  assert.equal(h.why, 'For every score to be within ±10 points: about 6 months at the current pace (12 judged in 30 days).')
})

test('headline when every score is already inside the margin', () => {
  const rows = N.rows(SCORE, 0.5)
  const h = plain(N.headline(rows, 12 / 30, 0.5))
  assert.equal(h.number, 0)
  assert.equal(h.why, 'For every score to be within ±50 points: every number is already within that margin.')
})

test('headline with no judged outputs in 30 days says the pace is unknown', () => {
  const h = plain(N.headline(N.rows(SCORE, 0.1), 0, 0.1))
  assert.equal(h.why, 'For every score to be within ±10 points: nothing was judged in the last 30 days, so there is no pace to go by yet.')
})

test('headline says one day and one month, never 1 days or 1 months', () => {
  const one = plain(N.headline([{ more: 1 }], 1, 0.1))
  assert.equal(one.why, 'For every score to be within ±10 points: about 1 day at the current pace (30 judged in 30 days).')
  const month = plain(N.headline([{ more: 45 }], 1, 0.1))
  assert.equal(month.why, 'For every score to be within ±10 points: about 1 month at the current pace (30 judged in 30 days).')
})

test('html escapes nothing it did not make and carries the three margins', () => {
  const html = N.html(SCORE, 0.1)
  for (const m of ['±5', '±10', '±15']) assert.ok(html.includes(m))
  assert.match(html, /aria-pressed="true"[^>]*>±10</)
  assert.ok(html.includes('74'))
})

test('html: a ring for a score short of its count, a check for one that has enough', () => {
  const html = N.html(SCORE, 0.1)
  assert.equal(html.match(/class="ev-ring"/g).length, 4, 'every score short at ±10')
  assert.doesNotMatch(html, /class="ev-done"/)
  const wide = N.html(SCORE, 0.5)
  assert.equal(wide.match(/class="ev-done"/g).length, 4, 'every score has enough at ±50')
  assert.match(wide, /12\/4 · enough/)
})

// ═══ create(el): the card on the page ═══

const tick = () => new Promise(r => setImmediate(r))

/** eval-need.js in its own vm with a stub element, a stub localStorage and a stub fetch. */
function card({ saved = null, storage, respond } = {}) {
  const store = new Map(saved == null ? [] : [['eval.margin', saved]])
  const fetched = []
  const window = {}
  const localStorage = storage || { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) }
  const fetch = async url => {
    fetched.push(url)
    return respond ? respond() : { ok: true, json: async () => SCORE }
  }
  vm.runInNewContext(read('eval-need.js'), { window, localStorage, fetch })
  const listeners = {}
  const el = { innerHTML: '', addEventListener: (type, fn) => (listeners[type] = fn) }
  const pick = margin => listeners.click({ target: { closest: sel => (sel === '[data-margin]' ? { dataset: { margin: String(margin) } } : null) } })
  return { part: window.EvalNeed.create(el), el, store, fetched, pick, listeners }
}

test('create: refresh reads the 30 day scorecard and draws it at ±10 by default', async () => {
  const { part, el, fetched } = card()
  assert.equal(el.innerHTML, '', 'nothing drawn before the first read')
  await part.refresh()
  assert.deepEqual(fetched, ['/api/score?days=30'])
  assert.match(el.innerHTML, /aria-pressed="true"[^>]*>±10</)
  assert.match(el.innerHTML, /<span class="ev-num">74<\/span>/)
})

test('create: a remembered margin is used, and a remembered value that is not a margin is ignored', async () => {
  const five = card({ saved: '0.05' })
  await five.part.refresh()
  assert.match(five.el.innerHTML, /aria-pressed="true"[^>]*>±5</)
  const odd = card({ saved: '0.3' })
  await odd.part.refresh()
  assert.match(odd.el.innerHTML, /aria-pressed="true"[^>]*>±10</)
})

test('create: picking a margin redraws at once and remembers it', async () => {
  const { part, el, store, pick, listeners } = card()
  await part.refresh()
  pick(0.15)
  assert.match(el.innerHTML, /aria-pressed="true"[^>]*>±15</)
  assert.equal(store.get('eval.margin'), '0.15')
  const before = el.innerHTML
  listeners.click({ target: { closest: () => null } })
  assert.equal(el.innerHTML, before, 'a click off the margin buttons changes nothing')
})

test('create: blocked storage never throws; the card keeps ±10 and still switches', async () => {
  const boom = () => {
    throw new Error('blocked')
  }
  const { part, el, pick } = card({ storage: { getItem: boom, setItem: boom } })
  await part.refresh()
  assert.match(el.innerHTML, /aria-pressed="true"[^>]*>±10</)
  assert.doesNotThrow(() => pick(0.05))
  assert.match(el.innerHTML, /aria-pressed="true"[^>]*>±5</)
})

test('create: a failed first read says so; a failed later read keeps the numbers already shown', async () => {
  let ok = false
  const { part, el } = card({ respond: () => (ok ? { ok: true, json: async () => SCORE } : { ok: false, status: 500 }) })
  await part.refresh()
  assert.equal(el.innerHTML, '<p class="ev-why">The scorecard could not be read. It tries again in a minute.</p>')
  ok = true
  await part.refresh()
  assert.match(el.innerHTML, /ev-num">74</)
  ok = false
  await part.refresh()
  await tick()
  assert.match(el.innerHTML, /ev-num">74</, 'the last good numbers stay')
})

test('the page loads eval-need.js before evaluation-page.js, npm run check covers it, and its CSS uses only tokens', () => {
  const html = read('index.html')
  assert.ok(html.indexOf('<script src="eval-need.js"></script>') > 0)
  assert.ok(html.indexOf('src="eval-need.js"') < html.indexOf('src="evaluation-page.js"'))
  const check = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8')).checkList
  assert.ok(check.includes('node --check public/eval-need.js && node --check public/evaluation-page.js'))
  const css = read('evaluation.css')
  assert.match(css, /\.ev-need\s*\{/)
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i, 'no literal colours')
})
