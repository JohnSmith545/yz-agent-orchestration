// test/detect-ui.test.mjs
// The page half of orchestration detection: the toasts' words (detect-watch.js), the Add as project body
// (detect-add.js), the orchestration cards (orch-cards.js) and the usage hover card (project-usage.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const load = (...files) => {
  const ctx = vm.createContext({ window: {} })
  for (const f of files) vm.runInContext(read(f), ctx)
  return ctx.window
}
const plain = v => JSON.parse(JSON.stringify(v))

// ═══ detect-watch.js ═══

test('the three toasts say what happened, in the words the user asked for', () => {
  const W = load('detect-watch.js').DetectWatch
  const m = plain(W.messages([
    { seq: 1, kind: 'new', key: 'c:/w/odyssey', name: 'Odyssey' },
    { seq: 2, kind: 'offline', key: 'c:/w/odyssey', name: 'Odyssey' },
    { seq: 3, kind: 'online', key: 'c:/w/odyssey', name: 'Odyssey' },
  ]))
  assert.deepEqual(m.map(x => x.title), ['New agent orchestration detected', 'Odyssey orchestration is offline', 'Odyssey orchestration is online'])
  assert.equal(m[0].body, 'Odyssey is running Claude agents.')
  assert.equal(m[0].add, true)
  assert.equal(m[1].add, false)
})

test('a name is escaped in the toast html', () => {
  const W = load('detect-watch.js').DetectWatch
  const [m] = W.messages([{ seq: 1, kind: 'new', key: 'k', name: '<img src=x>' }])
  assert.ok(!m.html.includes('<img'))
})

test('a name is escaped in the offline and online toasts too', () => {
  const W = load('detect-watch.js').DetectWatch
  const ms = W.messages([{ seq: 1, kind: 'offline', key: 'k', name: '<img src=x>' }, { seq: 2, kind: 'online', key: 'k', name: '<img src=x>' }])
  for (const m of ms) {
    assert.ok(!m.html.includes('<img'), m.html)
    assert.ok(m.html.includes('&lt;img src=x&gt;'), m.html)
  }
})

test('only events from the last 10 minutes are worth a toast, and per orchestration only the newest', () => {
  const W = load('detect-watch.js').DetectWatch
  const NOW = Date.parse('2026-11-28T12:00:00Z')
  const ago = min => new Date(NOW - min * 60_000).toISOString()
  const picked = plain(W.recent([
    { seq: 1, kind: 'new', key: 'a', name: 'A', at: ago(11) }, // too old
    { seq: 2, kind: 'new', key: 'b', name: 'B', at: ago(9) },
    { seq: 3, kind: 'offline', key: 'b', name: 'B', at: ago(1) }, // the newest for b
    { seq: 4, kind: 'new', key: 'c', name: 'C' }, // no time: never a toast
    { seq: 5, kind: 'new', key: 'd', name: 'D', at: 'not a time' },
    { seq: 6, kind: 'new', key: 'e', name: 'E', at: ago(10) }, // exactly 10 minutes still counts
  ], NOW))
  assert.deepEqual(picked.map(e => e.seq), [3, 6])
  assert.deepEqual(plain(W.recent(undefined, NOW)), [])
})

test('the watcher remembers the last event it showed, guarded', () => {
  const js = read('detect-watch.js')
  assert.match(js, /try\s*\{[^}]*localStorage\.getItem/s)
  assert.match(js, /try\s*\{[^}]*localStorage\.setItem/s)
  assert.match(js, /\/api\/detected/)
})

test('a toast button can send a feature its own event: notify.js keeps the kind and dispatches notify:action', () => {
  const js = read('notify.js')
  assert.match(js, /const KINDS = \[[^\]]*'event'[^\]]*\]/)
  assert.match(js, /case 'event':[^\n]*document\.dispatchEvent\(new CustomEvent\('notify:action', \{ detail: a \}\)\)/)
})

test('the Add as project button is plain data, so the alerts history copy keeps all of it', () => {
  const W = load('detect-watch.js').DetectWatch
  const list = [
    { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null },
    { key: 'c:/w/flinki', name: 'Flinki', projectId: 'flinki' },
  ]
  const [fresh, already, gone, offline] = W.messages([
    { seq: 1, kind: 'new', key: 'c:/w/odyssey', name: 'Odyssey' },
    { seq: 2, kind: 'new', key: 'c:/w/flinki', name: 'Flinki' },
    { seq: 3, kind: 'new', key: 'c:/w/gone', name: 'Gone' },
    { seq: 4, kind: 'offline', key: 'c:/w/odyssey', name: 'Odyssey' },
  ])
  const a = W.addAction(fresh, list)
  // notify.js toast() saves JSON.parse(JSON.stringify(action)): nothing may be lost in that copy
  assert.deepEqual(Object.keys(plain(a)).sort(), Object.keys(a).sort())
  assert.deepEqual(plain(a), { label: 'Add as project', kind: 'event', name: 'detect-add', key: 'c:/w/odyssey' })
  assert.equal(W.addAction(already, list), undefined, 'already a project')
  assert.equal(W.addAction(gone, list), undefined, 'no longer listed')
  assert.equal(W.addAction(offline, list), undefined, 'only a new orchestration offers it')
})

/**
 * detect-watch.js with a stand-in page: a document that records its listeners, fetch answering `answers` in turn
 * (the last one again after that; with `hold`, each answer waits for release(); with `hang`, it never answers and
 * only an abort of its signal ends it, as a real fetch), localStorage holding `stored` (or throwing on every call),
 * Notifier and DetectAdd that record their calls, timers the test fires itself, and tick() for the 10 s interval.
 */
const settle = () => new Promise(r => setTimeout(r, 0))
const minutesAgo = min => new Date(Date.now() - min * 60_000).toISOString()
async function watchPage({ answers, stored = null, blocked = false, hold = false, hang = false }) {
  const listeners = {}
  const document = {
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    dispatchEvent: ev => { for (const fn of listeners[ev.type] || []) fn(ev); return true },
  }
  const seen = { urls: [], signals: [], timers: [], toasts: [], desktops: [], opened: [], detected: [], saved: {} }
  document.addEventListener('detected', e => seen.detected.push(plain(e.detail)))
  const window = {
    document,
    Notifier: {
      toast: (html, opts) => seen.toasts.push({ html, ...opts }),
      desktop: (title, body, onClick) => seen.desktops.push({ title, body, onClick }),
    },
    DetectAdd: { open: o => seen.opened.push(o.key) },
  }
  const storage = {
    getItem: k => { if (blocked) throw new Error('blocked'); return k in seen.saved ? seen.saved[k] : stored },
    setItem: (k, v) => { if (blocked) throw new Error('blocked'); seen.saved[k] = v },
  }
  let interval = null
  let waiting = null
  const ctx = vm.createContext({
    window,
    document,
    localStorage: storage,
    fetch: (url, init) => {
      const answer = answers[Math.min(seen.urls.length, answers.length - 1)]
      seen.urls.push(url)
      seen.signals.push(init?.signal)
      const reply = { ok: true, json: async () => answer }
      if (hang) return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))
      return hold ? new Promise(r => { waiting = () => r(reply) }) : Promise.resolve(reply)
    },
    setInterval: fn => { interval = fn; return 0 },
    setTimeout: (fn, ms) => { const t = { fn, ms, cleared: false }; seen.timers.push(t); return t },
    clearTimeout: t => { if (t) t.cleared = true },
    AbortController,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail } },
  })
  vm.runInContext(read('detect-watch.js'), ctx)
  await settle() // the first poll, started on load
  const action = detail => document.dispatchEvent({ type: 'notify:action', detail })
  const tick = async () => { interval(); await settle() }
  const release = async () => { waiting(); await settle() }
  return { seen, action, tick, release }
}

test('a poll shows each event after the remembered one, sends detected, and the button opens Add as project', async () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true }
  const flinki = { key: 'c:/w/flinki', name: 'Flinki', projectId: 'flinki', online: true }
  const { seen, action } = await watchPage({
    stored: '4',
    answers: [{
      seq: 6,
      orchestrations: [odyssey, flinki],
      events: [{ seq: 5, kind: 'new', key: odyssey.key, name: 'Odyssey', at: minutesAgo(1) }, { seq: 6, kind: 'new', key: flinki.key, name: 'Flinki', at: minutesAgo(1) }],
    }],
  })
  assert.deepEqual(seen.urls, ['/api/detected?since=4'])
  assert.ok(seen.signals[0], 'the fetch can be aborted')
  assert.ok(seen.timers.length === 1 && seen.timers[0].cleared, 'its timeout is cleared once the poll answered')
  assert.deepEqual(seen.detected.map(d => d.seq), [6])
  assert.equal(seen.saved['detect.seenSeq'], '6')
  assert.equal(seen.toasts.length, 2)
  assert.deepEqual(plain(seen.toasts[0].action), { label: 'Add as project', kind: 'event', name: 'detect-add', key: odyssey.key })
  assert.equal(seen.toasts[0].sticky, true)
  assert.equal(seen.toasts[1].action, undefined, 'Flinki is already a project')

  action({ label: 'Add as project', kind: 'event', name: 'detect-add', key: odyssey.key })
  assert.deepEqual(seen.opened, [odyssey.key])
  action({ kind: 'event', name: 'detect-add', key: flinki.key }) // already a project
  action({ kind: 'event', name: 'detect-add', key: 'c:/w/gone' }) // no longer listed
  action({ kind: 'event', name: 'switch-project', key: odyssey.key }) // another feature's button
  assert.deepEqual(seen.opened, [odyssey.key], 'none of those opens anything')

  seen.desktops[0].onClick()
  assert.deepEqual(seen.opened, [odyssey.key, odyssey.key], 'the desktop alert opens it too')
  assert.equal(seen.desktops[1].onClick, null)
})

test('a browser with nothing remembered, or with storage blocked, starts from now', async () => {
  const answers = [{ seq: 9, orchestrations: [], events: [] }]
  const fresh = await watchPage({ answers })
  assert.deepEqual(fresh.seen.urls, ['/api/detected'])
  assert.equal(fresh.seen.saved['detect.seenSeq'], '9')
  const blocked = await watchPage({ answers, blocked: true })
  assert.deepEqual(blocked.seen.urls, ['/api/detected'])
  assert.deepEqual(blocked.seen.detected.map(d => d.seq), [9], 'the poll still ran')
})

test('a long gap shows one toast per orchestration from the last 10 minutes, and still moves past every event', async () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true }
  const flinki = { key: 'c:/w/flinki', name: 'Flinki', projectId: null, online: false }
  const { seen } = await watchPage({
    stored: '1',
    answers: [{
      seq: 4,
      orchestrations: [odyssey, flinki],
      events: [
        { seq: 2, kind: 'new', key: odyssey.key, name: 'Odyssey', at: minutesAgo(120) }, // from the gap: no toast
        { seq: 3, kind: 'new', key: flinki.key, name: 'Flinki', at: minutesAgo(2) },
        { seq: 4, kind: 'offline', key: flinki.key, name: 'Flinki', at: minutesAgo(1) }, // the newest for Flinki
      ],
    }],
  })
  assert.deepEqual(seen.toasts.map(t => t.html), ['<b>Flinki</b> orchestration is offline.'])
  assert.deepEqual(seen.desktops.map(d => d.title), ['Flinki orchestration is offline'])
  assert.equal(seen.saved['detect.seenSeq'], '4', 'the seq moves past the events it did not show')
})

test('with storage blocked, the page keeps the seq itself, so the second poll still shows what happened', async () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true }
  const page = await watchPage({
    blocked: true,
    answers: [
      { seq: 9, orchestrations: [], events: [] },
      { seq: 10, orchestrations: [odyssey], events: [{ seq: 10, kind: 'new', key: odyssey.key, name: 'Odyssey', at: minutesAgo(0) }] },
    ],
  })
  await page.tick()
  assert.deepEqual(page.seen.urls, ['/api/detected', '/api/detected?since=9'])
  assert.deepEqual(page.seen.toasts.map(t => t.html), ['<b>New agent orchestration detected</b><br>Odyssey is running Claude agents.'])
})

test('a tick while a poll is still waiting on the server fetches nothing', async () => {
  const page = await watchPage({ hold: true, answers: [{ seq: 1, orchestrations: [], events: [] }] })
  assert.equal(page.seen.urls.length, 1, 'the first poll is waiting')
  await page.tick()
  assert.equal(page.seen.urls.length, 1, 'no second fetch while the first is in flight')
  await page.release()
  await page.tick()
  assert.equal(page.seen.urls.length, 2, 'once it answered, the next tick polls again')
})

test('a poll the server never answers is aborted after 8 seconds, and the next tick fetches again', async () => {
  const page = await watchPage({ hang: true, answers: [{ seq: 1, orchestrations: [], events: [] }] })
  assert.equal(page.seen.urls.length, 1)
  const [timer] = page.seen.timers
  assert.equal(timer.ms, 8000)
  await page.tick()
  assert.equal(page.seen.urls.length, 1, 'still in flight: the tick skips')
  timer.fn() // eight seconds pass
  await settle()
  assert.equal(page.seen.signals[0].aborted, true, 'the hung request is aborted')
  assert.equal(timer.cleared, true, 'and its timer cleared')
  await page.tick()
  assert.equal(page.seen.urls.length, 2, 'the in-flight flag cleared, so detection goes on')
})

test('detect-watch.js loads right after notify.js and is in npm run check', () => {
  assert.match(read('index.html'), /<script src="notify\.js"><\/script>\r?\n<script src="detect-watch\.js"><\/script>/)
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'))
  assert.match(pkg.checkList, /node --check public\/detect-watch\.js/)
})
