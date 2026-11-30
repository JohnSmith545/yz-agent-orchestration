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

test('needFor: never fewer than the rule-of-three count, so a worse score is never closer to enough', () => {
  assert.equal(N.needFor(0.944, 0.1), 30)
  assert.equal(N.needFor(17 / 18, 0.1), N.needFor(17 / 17, 0.1), '17 of 18 needs as many as 17 of 17, not 21')
  assert.equal(N.needFor(0.5, 0.15), 43, 'above the floor the normal approximation still rules')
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

test('html: the gap from the all-time scorecard, the pace from the 30 day one', () => {
  const recent = { correctness: { value: 0.5, right: 6, judged: 12 }, recall: { value: 0, top: 0, bottom: 0 } }
  const html = N.html(SCORE, 0.1, recent)
  assert.match(html, /<span class="ev-num">74<\/span>/)
  assert.ok(html.includes('For every score to be within ±10 points: about 6 months at the current pace (12 judged in 30 days).'))
  // Regression (final review, 2026-12-01): with no 30 day scorecard it said nothing was judged, which was not known
  assert.ok(N.html(SCORE, 0.1).includes('the pace could not be read. It tries again in a minute.'), 'no 30 day scorecard: the pace is unknown, not zero')
  assert.ok(!N.html(SCORE, 0.1).includes('nothing was judged'))
})

test('headline with no pace at all (the 30 day read never answered) says it could not be read, never that nothing was judged', () => {
  for (const perDay of [null, undefined]) {
    const h = plain(N.headline(N.rows(SCORE, 0.1), perDay, 0.1))
    assert.equal(h.number, 74)
    assert.equal(h.why, 'For every score to be within ±10 points: the pace could not be read. It tries again in a minute.')
  }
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
  assert.match(wide, /12\/6 · enough/, 'never fewer than the rule-of-three count: 6 at ±50')
})

test('html: the big number and its sentence sit in one polite live region', () => {
  assert.match(N.html(SCORE, 0.1), /<div class="ev-live" aria-live="polite"><div class="ev-big">[\s\S]*<\/div>\s*<p class="ev-why">[^<]*<\/p><\/div><ol class="ev-rows">/)
})

test('html: one more judged output, otherwise outputs', () => {
  const one = { ...SCORE, correctness: { value: 1, right: 29, judged: 29 } }
  for (const k of ['recall', 'precision', 'accuracy']) one[k] = { value: 1, top: 30, bottom: 30 }
  assert.match(N.html(one, 0.1), /<span class="ev-num">1<\/span><span>more judged output<\/span>/)
  assert.match(N.html(SCORE, 0.1), /<span class="ev-num">74<\/span><span>more judged outputs<\/span>/)
})

// ═══ create(el): the card on the page ═══

// The 30 day scorecard: only its correctness.judged is read (the pace). Its other numbers differ from SCORE on
// purpose, so a have count taken from the wrong body shows.
const RECENT = {
  window: { days: 30 },
  precision: { value: 0.5, top: 1, bottom: 2 },
  recall: { value: 0.5, top: 1, bottom: 2 },
  accuracy: { value: 0.5, top: 2, bottom: 4 },
  correctness: { value: 0.5, right: 3, judged: 6 },
}
const ok = body => ({ ok: true, json: async () => body })
const DOWN = { ok: false, status: 500 }
const both = url => ok(url.endsWith('days=all') ? SCORE : RECENT)

// The card the way the markup is laid out: the head, the live number and sentence, the rows.
const MARK = ['<div class="ev-need-head">', '</div><div class="ev-live" aria-live="polite">', '</div><ol class="ev-rows">', '</ol>']
const SLOT = { '.ev-need-head': 'head', '.ev-live': 'live', '.ev-rows': 'list' }

/** A stand-in for the card element and the document. A full innerHTML write and a write to each part are counted,
 *  and focus moves the way a browser moves it: replacing the part that holds the focused button drops focus to the
 *  body. */
function fakeDom() {
  const BODY = { inCard: false }
  const document = { activeElement: BODY }
  const writes = { full: 0, head: 0, live: 0, list: 0 }
  const focused = []
  const listeners = {}
  let raw = ''
  let parts = null
  const drop = part => {
    if (document.activeElement.inCard && (part === 'all' || document.activeElement.part === part)) document.activeElement = BODY
  }
  const button = label => ({ inCard: true, part: 'head', label, focus() { document.activeElement = this; focused.push(label) } })
  const el = {
    get innerHTML() {
      return parts ? MARK[0] + parts.head + MARK[1] + parts.live + MARK[2] + parts.list + MARK[3] : raw
    },
    set innerHTML(v) {
      writes.full++
      raw = v
      parts = v.startsWith(MARK[0])
        ? { head: v.slice(MARK[0].length, v.indexOf(MARK[1])), live: v.slice(v.indexOf(MARK[1]) + MARK[1].length, v.indexOf(MARK[2])), list: v.slice(v.indexOf(MARK[2]) + MARK[2].length, -MARK[3].length) }
        : null
      drop('all')
    },
    addEventListener: (type, fn) => (listeners[type] = fn),
    contains: node => Boolean(node?.inCard),
    querySelector(sel) {
      const name = SLOT[sel]
      if (name && parts) return { set innerHTML(v) { writes[name]++; parts[name] = v; drop(name) } }
      if (sel === '.ev-margin[aria-pressed="true"]') {
        const m = el.innerHTML.match(/aria-pressed="true"[^>]*>(±\d+)</)
        return m && button(m[1])
      }
      return null
    },
  }
  return { el, document, writes, focused, listeners, button }
}

/** eval-need.js in its own vm with the stand-in card, a stub localStorage and a stub fetch answering by URL. */
function card({ saved = null, storage, respond = both } = {}) {
  const store = new Map(saved == null ? [] : [['eval.margin', saved]])
  const fetched = []
  const window = {}
  const localStorage = storage || { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) }
  const fetch = async url => (fetched.push(url), respond(url))
  const dom = fakeDom()
  vm.runInNewContext(read('eval-need.js'), { window, localStorage, fetch, document: dom.document })
  // a click on a margin button: the browser has focused the button first
  const pick = margin => {
    dom.document.activeElement = dom.button(`±${Math.round(margin * 100)}`)
    dom.listeners.click({ target: { closest: sel => (sel === '[data-margin]' ? { dataset: { margin: String(margin) } } : null) } })
  }
  return { part: window.EvalNeed.create(dom.el), store, fetched, pick, ...dom }
}

test('create: refresh reads the all-time and the 30 day scorecards and draws them at ±10 by default', async () => {
  const { part, el, fetched } = card()
  assert.equal(el.innerHTML, '', 'nothing drawn before the first read')
  await part.refresh()
  assert.deepEqual(fetched, ['/api/score?days=all', '/api/score?days=30'])
  assert.match(el.innerHTML, /aria-pressed="true"[^>]*>±10</)
  assert.match(el.innerHTML, /<span class="ev-num">74<\/span>/)
})

test('create: have counts come from the all-time scorecard, the pace from the 30 day one', async () => {
  const { part, el } = card()
  await part.refresh()
  assert.ok(el.innerHTML.includes('12/86 · 74 more'), 'Right first time: 12 judged so far, from the all-time body')
  assert.ok(el.innerHTML.includes('21/60 · 39 more'), 'Recall: 21 from the all-time body, not 2 from the 30 day one')
  assert.ok(el.innerHTML.includes('For every score to be within ±10 points: about 12 months at the current pace (6 judged in 30 days).'), 'the pace: 6 judged in the last 30 days')
})

test('create: when only the 30 day read fails, the counts show and the pace is unknown', async () => {
  const { part, el } = card({ respond: url => (url.endsWith('days=all') ? ok(SCORE) : DOWN) })
  await part.refresh()
  assert.match(el.innerHTML, /<span class="ev-num">74<\/span>/)
  assert.ok(el.innerHTML.includes('12/86 · 74 more'))
  // Regression (final review, 2026-12-01): this said nothing was judged in the last 30 days, which was not known
  assert.ok(el.innerHTML.includes('For every score to be within ±10 points: the pace could not be read. It tries again in a minute.'))
  assert.ok(!el.innerHTML.includes('nothing was judged'))
})

test('create: a 30 day read that fails after a good one keeps the last pace', async () => {
  let down = false
  const { part, el } = card({ respond: url => (url.endsWith('days=all') ? ok(SCORE) : down ? DOWN : ok(RECENT)) })
  await part.refresh()
  const pace = 'about 12 months at the current pace (6 judged in 30 days).'
  assert.ok(el.innerHTML.includes(pace))
  down = true
  await part.refresh()
  assert.ok(el.innerHTML.includes(pace), 'the last pace stays')
  assert.ok(!el.innerHTML.includes('could not be read'))
})

test('create: a remembered margin is used, and a remembered value that is not a margin is ignored', async () => {
  const five = card({ saved: '0.05' })
  await five.part.refresh()
  assert.match(five.el.innerHTML, /aria-pressed="true"[^>]*>±5</)
  const odd = card({ saved: '0.3' })
  await odd.part.refresh()
  assert.match(odd.el.innerHTML, /aria-pressed="true"[^>]*>±10</)
})

test('create: picking a margin redraws at once, in place, and remembers it', async () => {
  const { part, el, store, pick, listeners, writes } = card()
  await part.refresh()
  pick(0.15)
  assert.match(el.innerHTML, /aria-pressed="true"[^>]*>±15</)
  assert.equal(store.get('eval.margin'), '0.15')
  assert.equal(writes.full, 1, 'the card is drawn whole once; after that its parts change in place')
  assert.equal(writes.live, 1, 'the live number and sentence change inside the same element, so a screen reader hears it')
  const before = el.innerHTML
  listeners.click({ target: { closest: () => null } })
  assert.equal(el.innerHTML, before, 'a click off the margin buttons changes nothing')
})

test('create: a margin pick puts keyboard focus back on the pressed margin button', async () => {
  const { part, pick, document, focused } = card()
  await part.refresh()
  pick(0.05)
  assert.deepEqual(focused, ['±5'])
  assert.equal(document.activeElement.label, '±5')
})

test('create: a refresh never moves focus, inside the card or outside it, and one that changes nothing writes nothing', async () => {
  let recent = RECENT
  const { part, document, focused, writes, button } = card({ respond: url => ok(url.endsWith('days=all') ? SCORE : recent) })
  await part.refresh()
  const outside = document.activeElement
  await part.refresh()
  assert.equal(document.activeElement, outside, 'focus outside the card stays there')
  assert.deepEqual({ ...writes }, { full: 1, head: 0, live: 0, list: 0 }, 'the same numbers: nothing written, so nothing read out again')
  document.activeElement = button('±15') // a keyboard user resting on a margin they have not picked
  recent = { ...RECENT, correctness: { ...RECENT.correctness, judged: 9 } }
  await part.refresh()
  assert.equal(writes.live, 1, 'a new pace rewrites the live sentence')
  assert.equal(document.activeElement.label, '±15', 'and focus stays where it was')
  assert.deepEqual(focused, [])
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

test('create: a failed first all-time read says so; a failed later one keeps the numbers already shown', async () => {
  let up = false
  const { part, el } = card({
    respond: url => {
      if (up) return both(url)
      if (url.endsWith('days=all')) throw new TypeError('offline')
      return ok(RECENT)
    },
  })
  await part.refresh()
  assert.equal(el.innerHTML, '<p class="ev-why">The scorecard could not be read. It tries again in a minute.</p>')
  up = true
  await part.refresh()
  assert.match(el.innerHTML, /ev-num">74</)
  const shown = el.innerHTML
  up = false
  await part.refresh()
  assert.equal(el.innerHTML, shown, 'the last good numbers stay, pace and all')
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
