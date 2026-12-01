// test/brief-view.test.mjs
// The brief on the Agents page (brief-view.js): F1, time per job and tokens, each with a 30 day bar strip and a link
// to the Evaluation page, built from the same pure views the full strips use. Also its DOM half (brief-strip.js) in a
// vm with a stub element and a stub fetch, and the wiring (index.html, npm run check).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
for (const f of ['shell.js', 'app.js', 'score-view.js', 'time-view.js', 'token-view.js', 'brief-view.js']) vm.runInContext(read(f), ctx)
const B = ctx.window.BriefView
const plain = v => JSON.parse(JSON.stringify(v))

const SCORE = {
  window: { days: 30, from: '2026-10-29T00:00:00.000Z', stallDays: 7 },
  counts: { delivered: 17, slipped: 0, missed: 4, caught: 11 },
  lists: { slipped: [], missed: [] },
  precision: { value: 1, top: 17, bottom: 17 },
  recall: { value: 17 / 21, top: 17, bottom: 21 },
  accuracy: { value: 28 / 32, top: 28, bottom: 32 },
  f: { 1: { value: 0.894, beta: 1 }, 4: { value: 0.82, beta: 4 } },
  correctness: { value: 4 / 12, right: 4, judged: 12 },
  agents: [], inFlight: 3, builtAt: '2026-11-28T00:00:00.000Z',
}

test('three cards in order: F1, time per job, tokens', () => {
  const c = plain(B.cards({ score: SCORE, time: null, tokens: null }))
  assert.deepEqual(c.map(x => x.key), ['f1', 'time', 'tokens'])
  assert.equal(c[0].title, 'F1 score')
  assert.equal(c[0].value, '89%')
  assert.equal(c[0].sub, 'precision 100% · recall 81%')
  assert.equal(c[0].href, '#/evaluation')
})

// Regression (final review, 2026-12-01): a card with no answer YET said No scorecard yet, No finished job yet and No
// tokens yet, which claims there is no data. Until an answer comes it says Loading…; a read that failed says so.
test('a card with no answer yet says Loading…, not that there is no data, and keeps its link', () => {
  for (const c of [plain(B.cards({ score: null, time: null, tokens: null })), plain(B.cards({}, { score: 'loading', time: 'loading', tokens: 'loading' }))]) {
    for (const card of c) {
      assert.equal(card.empty, true)
      assert.equal(card.value, '–')
      assert.equal(card.sub, 'Loading…')
      assert.ok(card.href.startsWith('#/evaluation'))
    }
  }
})

test('a card whose read failed before any answer came says Could not be read', () => {
  const c = plain(B.cards({}, { score: 'failed', time: 'failed', tokens: 'failed' }))
  for (const card of c) {
    assert.equal(card.value, '–')
    assert.equal(card.sub, 'Could not be read')
    assert.equal(card.empty, true)
  }
})

test('a failed read after a good one keeps the last numbers (the card shows what it has, not the failure)', () => {
  const [f1, time] = plain(B.cards({ score: SCORE, time: TIME }, { score: 'failed', time: 'failed', tokens: 'loading' }))
  assert.equal(f1.value, '89%')
  assert.equal(time.value, '2 h')
})

test('html: one card per entry, an icon tile each, a bar strip, the link text, values escaped', () => {
  const html = B.html([{ key: 'f1', title: 'F1 <b>', value: '89%', sub: 's', foot: 'f', bars: [{ height: 50 }], href: '#/evaluation', link: 'Evaluation', icon: ['M1 1h2'], empty: false }])
  assert.ok(html.includes('F1 &lt;b&gt;'))
  assert.match(html, /class="bf-tile"/)
  assert.match(html, /class="bf-bars"/)
  assert.match(html, /href="#\/evaluation"/)
  assert.match(html, /data-glow/)
})

test('the Agents page shows the brief, not the three full strips', () => {
  const js = read('agents-page.js')
  assert.match(js, /BriefStrip\?*\.create\(/)
  assert.doesNotMatch(js, /ScoreStrip\?*\.create\(/)
  assert.doesNotMatch(js, /TimeStrip\?*\.create\(/)
  assert.doesNotMatch(js, /TokenStrip\?*\.create\(/)
  assert.match(js, /id="plBrief"/)
})

// ═══ the cards with real numbers, and with answers that hold nothing ═══

const TIME = {
  window: { days: 30 },
  finished: { flows: 5, tickets: 4, jobs: 1 },
  rates: { perDay: 0.2, perHour: 0.5 },
  took: { median: 2 * 3600_000, mean: 3 * 3600_000, fastest: 600_000, slowest: 9 * 3600_000 },
  bars: [{ day: '2026-11-27', count: 2 }, { day: '2026-11-28', count: 0 }],
}
const TOKENS = {
  window: { days: 30 },
  totals: { all: 1_234_567, input: 1000, output: 2000, cacheWrite: 3000, cacheRead: 4000 },
  cost: { usd: 12.5 },
  perJob: { tokens: 45_200, jobs: 3, tickets: 2, otherJobs: 1 },
  cacheShare: 0.923,
  bars: [{ day: '2026-11-27', tokens: 10 }, { day: '2026-11-28', tokens: 5 }],
}

test('the F1 card: how many were delivered over the 30 days, under the number', () => {
  const [f1] = plain(B.cards({ score: SCORE }))
  assert.equal(f1.foot, '17 delivered in 30 days')
  assert.equal(f1.empty, false)
  assert.deepEqual(f1.bars, [], 'the scorecard has no per day bars')
})

test('the time card: the median time per job, how many finished, and the bars per day', () => {
  const [, time] = plain(B.cards({ time: TIME }))
  assert.equal(time.title, 'Time per job')
  assert.equal(time.value, '2 h')
  assert.equal(time.sub, 'median')
  assert.equal(time.foot, '4 tickets finished')
  assert.deepEqual(time.bars.map(b => b.height), [100, 0])
  assert.equal(time.empty, false)
})

// Regression (final review, 2026-12-01): the value was a bare $12.50, which reads as a bill. The cost is an estimate at
// API prices, and the line under the title says so first.
test('the tokens card: the estimated cost, said to be an estimate, the tokens and the cache share, tokens a job', () => {
  const [, , tokens] = plain(B.cards({ tokens: TOKENS }))
  assert.equal(tokens.title, 'Tokens')
  assert.equal(tokens.value, '$12.50')
  assert.equal(tokens.sub, 'est. cost · 1.2M · 92.3% cached')
  assert.equal(tokens.foot, '45.2K a job')
  assert.deepEqual(tokens.bars.map(b => b.height), [100, 50])
  assert.equal(tokens.empty, false)
})

test('the tokens card with no price set: the tokens are the number, and the line does not say them twice', () => {
  const [, , tokens] = plain(B.cards({ tokens: { ...TOKENS, cost: { usd: null, unpriced: ['m'] }, perJob: null } }))
  assert.equal(tokens.value, '1.2M')
  assert.equal(tokens.sub, '92.3% cached')
  assert.equal(tokens.foot, '', 'nothing finished: no tokens a job')
})

// An answer that holds nothing must never put a long sentence where the big number goes, nor glue words that do not
// read ('Nothing finished yet finished', 'Not enough data yet cached'): a dash, and the plain reason on the line.
test('a scorecard with nothing counted: a dash and Not enough data yet, the delivered count kept', () => {
  const none = { ...SCORE, counts: { delivered: 0 }, precision: { value: null }, recall: { value: null }, accuracy: { value: null }, f: { 1: { value: null } }, correctness: {} }
  const [f1] = plain(B.cards({ score: none }))
  assert.equal(f1.value, '–')
  assert.equal(f1.sub, 'Not enough data yet')
  assert.equal(f1.foot, '0 delivered in 30 days')
  assert.equal(f1.empty, true)
})

test('Pipeline time with nothing finished in the 30 days: a dash, no glued foot, the empty days still drawn', () => {
  const [, time] = plain(B.cards({ time: { window: { days: 30 }, finished: { flows: 0 }, bars: [{ day: '2026-11-28', count: 0 }] } }))
  assert.equal(time.value, '–')
  assert.equal(time.sub, 'No finished job yet')
  assert.equal(time.foot, '')
  assert.deepEqual(time.bars.map(b => b.height), [0])
  assert.equal(time.empty, true)
})

test('Pipeline time with finished work but no start dated: a dash and Not enough data yet, the finished count kept', () => {
  const [, time] = plain(B.cards({ time: { ...TIME, took: null } }))
  assert.equal(time.value, '–')
  assert.equal(time.sub, 'Not enough data yet')
  assert.equal(time.foot, '4 tickets finished')
  assert.equal(time.empty, true)
})

test('Pipeline tokens with none in the 30 days: a dash and the view own words for the window', () => {
  const [, , tokens] = plain(B.cards({ tokens: { window: { days: 30 }, totals: { all: 0 }, bars: [] } }))
  assert.equal(tokens.value, '–')
  assert.equal(tokens.sub, 'None in the last 30 days')
  assert.equal(tokens.foot, '')
  assert.equal(tokens.empty, true)
})

test('html: a bar with height draws in the accent, an empty one at the floor; an empty card is marked', () => {
  const html = B.html([{ key: 'time', title: 'T', value: '–', sub: 's', foot: '', bars: [{ height: 100 }, { height: 0 }], href: '#/evaluation', link: 'Pipeline time', icon: [], empty: true }])
  assert.match(html, /<span style="height:100%" class="on"><\/span><span style="height:2%"><\/span>/)
  assert.match(html, /class="bf-card bf-empty"/)
  assert.match(html, /data-brief="time"/)
})

// Regression (seen in the browser, 2026-11-29): an empty card first wore a bare `empty` class, and styles.css has a
// global `.empty { padding: 18px; font-size: 13px }`, so empty cards sat padded inside their own border. Every class a
// brief card wears is styled by brief.css alone.
test('no class a brief card wears is styled by any other stylesheet', () => {
  const html = B.html(B.cards({ score: SCORE, time: TIME, tokens: TOKENS }).concat(B.cards({})))
  const classes = new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap(m => m[1].split(/\s+/)).filter(Boolean))
  assert.ok(classes.has('bf-empty') && classes.has('on'), 'the empty modifier and the lit bar are both drawn')
  const PUBLIC = path.join(HERE, '..', 'public')
  for (const f of fs.readdirSync(PUBLIC).filter(f => f.endsWith('.css') && f !== 'brief.css')) {
    const css = fs.readFileSync(path.join(PUBLIC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const c of classes) {
      // a bare top level rule for the class (`.empty {`, `.on,`), or any rule naming a bf- class
      const bare = new RegExp(`(^|[},]\\s*)\\.${c}\\s*[{,:]`, 'm')
      assert.doesNotMatch(css, c.startsWith('bf-') ? new RegExp(`\\.${c}\\b`) : bare, `${f} styles .${c}`)
    }
  }
})

test('every card names where its full numbers are', () => {
  const c = plain(B.cards({}))
  assert.deepEqual(c.map(x => x.link), ['Evaluation', 'Pipeline time', 'Pipeline tokens'])
})

// Regression (final review, 2026-12-01): Pipeline time and Pipeline tokens both opened the top of Evaluation, where
// neither strip is. Each link names its strip, and evaluation-page.js scrolls to it.
test('the Pipeline time and Pipeline tokens links open Evaluation at their own strip', () => {
  const c = plain(B.cards({}))
  assert.deepEqual(c.map(x => x.href), ['#/evaluation', '#/evaluation?part=time', '#/evaluation?part=tokens'])
})

test('Pipeline tokens while the transcripts are first read: the view own building words, never None or Loading', () => {
  const empty = plain(B.cards({ tokens: { window: { days: 30 }, totals: { all: 0 }, bars: [], building: true, progress: 0.4 } }))[2]
  assert.equal(empty.value, '–')
  assert.equal(empty.sub, 'Still reading the transcripts.')
  const partial = plain(B.cards({ tokens: { ...TOKENS, building: true, progress: 0.4 } }))[2]
  assert.equal(partial.value, '$12.50', 'the numbers so far still show')
  assert.equal(partial.foot, 'Still reading the transcripts.', 'and the foot says they are partial')
  // the same words as TokenView, so the two can never drift apart
  const tile = ctx.window.TokenView.tiles({ window: { days: 30 }, totals: { all: 0 }, building: true }).find(t => t.key === 'tokens')
  assert.equal(empty.sub, tile.line)
})

// Regression (final review, 2026-12-01): the F1 card has no per day bars, and drew an empty 34 px band for them.
test('html: a card with no bars draws no bar strip at all', () => {
  const html = B.html([{ key: 'f1', title: 'F1', value: '89%', sub: 's', foot: 'f', bars: [], href: '#/evaluation', link: 'Evaluation', icon: [], empty: false }])
  assert.doesNotMatch(html, /bf-bars/)
})

// ═══ the DOM half: brief-strip.js ═══

/** brief-strip.js in a vm with the pure views, a stub element and a fetch answering from `answers` (url -> body | Error | status). */
function strip(answers) {
  const window = {}
  const urls = []
  const pending = []
  const fetch = url => {
    urls.push(url)
    const a = answers[url]
    if (a === 'hold') return new Promise(resolve => pending.push(() => resolve({ ok: true, json: async () => answers.held[url] })))
    if (a instanceof Error) return Promise.reject(a)
    if (typeof a === 'number') return Promise.resolve({ ok: false, status: a, json: async () => ({}) })
    return Promise.resolve({ ok: true, json: async () => a })
  }
  const c = vm.createContext({ window, fetch })
  for (const f of ['shell.js', 'app.js', 'score-view.js', 'time-view.js', 'token-view.js', 'brief-view.js', 'brief-strip.js']) vm.runInContext(read(f), c)
  let html = ''
  let writes = 0
  const el = {
    attrs: {},
    setAttribute(k, v) {
      this.attrs[k] = v
    },
    get innerHTML() {
      return html
    },
    set innerHTML(v) {
      html = v
      writes++
    },
  }
  return { S: window.BriefStrip, el, urls, pending, writes: () => writes }
}
const URLS = ['/api/score?days=30', '/api/time?days=30', '/api/tokens?days=30']

test('BriefStrip: three Loading cards at once, then a refresh reads the three 30 day answers and paints them', async () => {
  const { S, el, urls } = strip({ [URLS[0]]: SCORE, [URLS[1]]: TIME, [URLS[2]]: TOKENS })
  const s = S.create(el)
  assert.equal(el.attrs['aria-label'], 'At a glance')
  assert.equal((el.innerHTML.match(/class="bf-card bf-empty"/g) || []).length, 3)
  assert.equal((el.innerHTML.match(/Loading…/g) || []).length, 3, 'no answer yet: never a claim that there is no data')
  await s.refresh()
  assert.deepEqual(urls, URLS)
  assert.match(el.innerHTML, /89%/)
  assert.match(el.innerHTML, /2 h/)
  assert.match(el.innerHTML, /\$12\.50/)
  assert.doesNotMatch(el.innerHTML, /bf-empty/)
})

test('BriefStrip: a failed read keeps the last numbers it had, as the full strips do', async () => {
  const answers = { [URLS[0]]: SCORE, [URLS[1]]: TIME, [URLS[2]]: TOKENS }
  const { S, el } = strip(answers)
  const s = S.create(el)
  await s.refresh()
  answers[URLS[0]] = new Error('offline')
  answers[URLS[1]] = 500
  await s.refresh()
  assert.match(el.innerHTML, /89%/, 'the score stays')
  assert.match(el.innerHTML, /2 h/, 'the time stays')
})

test('BriefStrip: a read that fails before any answer says Could not be read for that card only', async () => {
  const answers = { [URLS[0]]: new Error('offline'), [URLS[1]]: 500, [URLS[2]]: TOKENS }
  const { S, el } = strip(answers)
  const s = S.create(el)
  await s.refresh()
  assert.equal((el.innerHTML.match(/Could not be read/g) || []).length, 2, 'the score and the time')
  assert.match(el.innerHTML, /\$12\.50/, 'the tokens answered')
  assert.doesNotMatch(el.innerHTML, /Loading…/)
  answers[URLS[0]] = SCORE
  answers[URLS[1]] = TIME
  await s.refresh()
  assert.doesNotMatch(el.innerHTML, /Could not be read/, 'the next good read paints over the failure')
  assert.match(el.innerHTML, /89%/)
})

test('BriefStrip: the same numbers again leave the cards alone (a focused link keeps its focus)', async () => {
  const { S, el, writes } = strip({ [URLS[0]]: SCORE, [URLS[1]]: TIME, [URLS[2]]: TOKENS })
  const s = S.create(el)
  await s.refresh()
  const after = writes()
  await s.refresh()
  assert.equal(writes(), after)
})

test('BriefStrip: an older refresh that answers last never paints over a newer one', async () => {
  const answers = { [URLS[0]]: 'hold', [URLS[1]]: 'hold', [URLS[2]]: 'hold', held: { [URLS[0]]: { ...SCORE, f: { 1: { value: 0.5 } } }, [URLS[1]]: TIME, [URLS[2]]: TOKENS } }
  const { S, el, pending } = strip(answers)
  const s = S.create(el)
  const older = s.refresh()
  answers[URLS[0]] = SCORE
  answers[URLS[1]] = TIME
  answers[URLS[2]] = TOKENS
  await s.refresh()
  assert.match(el.innerHTML, /89%/)
  for (const go of pending) go()
  await older
  assert.match(el.innerHTML, /89%/, 'the older 50% answer was dropped')
  assert.doesNotMatch(el.innerHTML, />50%</)
})

// ═══ wiring ═══

test('wired in: the stylesheet after tokens.css, the two scripts after token-strip.js, and npm run check', () => {
  const html = read('index.html')
  assert.ok(html.indexOf('<link rel="stylesheet" href="brief.css">') > html.indexOf('<link rel="stylesheet" href="tokens.css">'))
  const at = s => html.indexOf(`<script src="${s}"></script>`)
  assert.ok(at('brief-view.js') > at('token-strip.js') && at('token-view.js') > 0, 'after the views it reads')
  assert.ok(at('brief-strip.js') > at('brief-view.js'))
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'))
  for (const f of ['public/brief-view.js', 'public/brief-strip.js']) assert.ok(pkg.checkList.includes(`node --check ${f}`), f)
})

test('brief.css: colour tokens only, the card and tile sizes from the design, one column under 720 px', () => {
  const css = read('brief.css')
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  assert.match(css, /\.bf-card \{[^}]*border-radius: var\(--radius-card\)/)
  assert.match(css, /\.bf-tile \{[^}]*width: 38px; height: 38px;[^}]*border-radius: 10px;[^}]*border: 1px solid var\(--line-hi\);[^}]*background: var\(--surface-2\)/)
  assert.match(css, /\.bf-tile svg \{[^}]*width: 18px; height: 18px;[^}]*stroke-width: 1\.7/)
  assert.match(css, /@media \(max-width: 720px\) \{ \.bf-row \{ grid-template-columns: minmax\(0, 1fr\); \} \}/)
})

// Regression (final review, 2026-12-01): the row stacked against the WINDOW, so with the panel open (or a narrow
// window beside it) the three cards squeezed into a column far narrower than 720 px. It stacks against its column.
test('the brief row stacks to one column when its column is under 760 px, whatever the window', () => {
  const css = read('brief.css')
  assert.match(css, /@container \(width < 760px\) \{ \.bf-row \{ grid-template-columns: minmax\(0, 1fr\); \} \}/)
  assert.match(read('pipeline.css'), /\.pl-main \{[^}]*container-type: inline-size/)
})
