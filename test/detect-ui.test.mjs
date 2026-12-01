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
async function watchPage({ answers, stored = null, blocked = false, readOnly = false, hold = false, hang = false }) {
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
    setItem: (k, v) => { if (blocked || readOnly) throw new Error(readOnly ? 'QuotaExceededError' : 'blocked'); seen.saved[k] = v },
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

test('storage that reads but refuses the write (full): the page seq wins, so the same events never toast twice', async () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true }
  const event = { seq: 5, kind: 'new', key: odyssey.key, name: 'Odyssey', at: minutesAgo(1) }
  const page = await watchPage({
    stored: '4',
    readOnly: true,
    answers: [{ seq: 5, orchestrations: [odyssey], events: [event] }, { seq: 5, orchestrations: [odyssey], events: [] }],
  })
  assert.equal(page.seen.toasts.length, 1)
  await page.tick()
  assert.deepEqual(page.seen.urls, ['/api/detected?since=4', '/api/detected?since=5'], 'never the stale stored 4 again')
  assert.equal(page.seen.toasts.length, 1)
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

// ═══ detect-add.js ═══

test('Add as project posts the folder, its name and the orchestration to clone; the default clones this dashboard', () => {
  const A = load('detect-add.js').DetectAdd
  const orch = { key: 'c:/w/odyssey', name: 'Odyssey', folder: 'c:/w/odyssey' }
  assert.deepEqual(plain(A.body(orch, { name: ' Odyssey ', repo: 'c:/w/odyssey', start: 'same' })), { name: 'Odyssey', repo: 'c:/w/odyssey', start: 'same' })
  assert.deepEqual(plain(A.body(orch, { name: 'Ody', start: 'o1234abcd' })).start, 'o1234abcd')
})

test('the body sends the detected folder as written when the field is untouched or empty, and falls back to the orchestration name and same', () => {
  const A = load('detect-add.js').DetectAdd
  const orch = { key: 'c:/work/odysseyapp', name: 'OdysseyApp', folder: 'C:\\Work\\OdysseyApp\\' }
  assert.deepEqual(plain(A.body(orch, {})), { name: 'OdysseyApp', repo: 'C:\\Work\\OdysseyApp\\', start: 'same' })
  assert.equal(A.body(orch, { repo: '  ' }).repo, 'C:\\Work\\OdysseyApp\\')
})

test('an edited folder is what Add as project sends, and no sessionCwdMatch is sent: the server takes the folder name', () => {
  const A = load('detect-add.js').DetectAdd
  const orch = { key: 'c:/work/repo/app', name: 'App', folder: 'C:\\Work\\repo\\app' }
  const b = plain(A.body(orch, { name: 'Repo', repo: ' C:\\Work\\repo ', start: 'same' }))
  assert.equal(b.repo, 'C:\\Work\\repo', 'the folder the user typed, trimmed')
  assert.ok(!('sessionCwdMatch' in b))
})

test('the dialog folder field is editable, named repo, and starts on the detected folder', () => {
  const A = load('detect-add.js').DetectAdd
  const html = A.dialogHtml({ name: 'App', folder: 'C:\\Work\\repo\\app"' }, { current: { name: 'Flinki' }, bank: [] })
  const input = html.match(/<label>Folder<input [^>]*>/)?.[0]
  assert.ok(input, html)
  assert.match(input, /name="repo"/)
  assert.match(input, /value="C:\\Work\\repo\\app&quot;"/)
  assert.doesNotMatch(input, /readonly/)
})

test('the Same as label names the orchestration on the first open: the bank is read before the projects, and its used name is the fallback', async () => {
  const calls = []
  let releaseBank = null
  const answers = {
    // a fresh install: this read seeds the bank, and only then does the project list name the orchestration
    '/api/orchestrations': { entries: [{ id: 'o1234abcd', name: 'Flinki 28 Nov' }], used: { id: 'o1234abcd', name: 'Flinki 28 Nov' } },
    '/api/projects': { projects: [{ id: 'flinki-v2', name: 'Flinki', current: true, orchestration: null }] },
  }
  const fetchFn = url => {
    calls.push(url)
    const reply = { ok: true, json: async () => answers[url] }
    return url === '/api/orchestrations' ? new Promise(r => { releaseBank = () => r(reply) }) : Promise.resolve(reply)
  }
  const A = vm.runInContext(`${read('detect-add.js')}; window.DetectAdd`, vm.createContext({ window: {}, AbortSignal }))
  const pending = A.context(fetchFn)
  await settle()
  assert.deepEqual(calls, ['/api/orchestrations'], 'the projects are not asked until the bank answered')
  releaseBank()
  const ctx = plain(await pending)
  assert.deepEqual(calls, ['/api/orchestrations', '/api/projects'])
  assert.deepEqual(ctx.current, { name: 'Flinki', orchestration: 'Flinki 28 Nov' })
  assert.match(A.dialogHtml({ name: 'App', folder: 'c:/w/app' }, ctx), /Same as Flinki \(Flinki 28 Nov\)/)
})

test('the dialog offers the current project orchestration first, then the bank, names escaped', () => {
  const A = load('detect-add.js').DetectAdd
  const html = A.dialogHtml({ name: 'Ody<b>', folder: 'c:/w/odyssey' }, { current: { name: 'Flinki', orchestration: 'Flinki agent orchestration' }, bank: [{ id: 'o1234abcd', name: 'Lean <i>' }] })
  assert.ok(html.indexOf('value="same"') < html.indexOf('value="o1234abcd"'))
  assert.match(html, /Same as Flinki \(Flinki agent orchestration\)/)
  assert.ok(!html.includes('<b>') && !html.includes('<i>'))
  assert.match(html, /role="dialog"/)
})

test('the dialog is modal and labelled by its title, says it does not switch, and has a place for the server error', () => {
  const A = load('detect-add.js').DetectAdd
  const html = A.dialogHtml({ name: 'Odyssey', folder: 'c:/w/odyssey' }, { current: { name: 'Flinki' }, bank: [] })
  assert.match(html, /aria-modal="true"/)
  const id = html.match(/aria-labelledby="([^"]+)"/)?.[1]
  assert.ok(id, 'labelled')
  assert.match(html, new RegExp(`<h2 id="${id}">Add Odyssey as a project</h2>`))
  assert.match(html, /<option value="same">Same as Flinki<\/option>/, 'no orchestration name: no brackets')
  assert.equal((html.match(/<option /g) || []).length, 1, 'an empty bank adds nothing')
  assert.match(html, /stays on Flinki until you switch/)
  assert.match(html, /class="dt-error" role="alert" hidden/)
  assert.ok(!html.includes('—'), 'no em dash')
})

test('send posts the body to POST /api/projects and returns the project, or the server error in plain words', async () => {
  const A = load('detect-add.js').DetectAdd
  const orch = { key: 'c:/w/odyssey', name: 'Odyssey', folder: 'c:/w/odyssey' }
  const calls = []
  const answering = (status, body) => async (url, init) => {
    calls.push({ url, init })
    return { ok: status < 300, status, json: async () => { if (body === undefined) throw new Error('not json'); return body } }
  }
  const ok = await A.send(orch, { name: 'Odyssey', start: 'same' }, answering(201, { ok: true, project: { id: 'odyssey', name: 'Odyssey' } }))
  assert.deepEqual(plain(ok), { project: { id: 'odyssey', name: 'Odyssey' } })
  assert.equal(calls[0].url, '/api/projects')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(calls[0].init.body), { name: 'Odyssey', repo: 'c:/w/odyssey', start: 'same' })

  const refused = await A.send(orch, { name: 'Odyssey' }, answering(400, { error: 'That folder is already the project Odyssey.' }))
  assert.deepEqual(plain(refused), { error: 'That folder is already the project Odyssey.' })
  assert.deepEqual(plain(await A.send(orch, { name: 'Odyssey' }, answering(500))), { error: 'Not added (500).' })
  const down = await A.send(orch, { name: 'Odyssey' }, async () => { throw new Error('Failed to fetch') })
  assert.match(down.error, /^Not added: the dashboard did not answer/)
})

test('the toast after adding names the project, escaped, and its Switch button is plain data the alerts history keeps whole', () => {
  const A = load('detect-add.js').DetectAdd
  const t = A.addedToast({ id: 'odyssey', name: 'Ody<b>' })
  assert.equal(t.html, '<b>Ody&lt;b&gt;</b> is now a project.')
  // notify.js toast() saves JSON.parse(JSON.stringify(action)): nothing may be lost in that copy
  assert.deepEqual(Object.keys(plain(t.action)).sort(), Object.keys(t.action).sort())
  assert.deepEqual(plain(t.action), { label: 'Switch', kind: 'event', name: 'switch-project', id: 'odyssey', projectName: 'Ody<b>' })
  assert.equal(A.addedToast(null).action, undefined, 'no project id: no button')
})

test('a Switch click (notify:action switch-project) switches through the Project menu; other buttons switch nothing', () => {
  const listeners = {}
  const document = {
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    dispatchEvent: ev => { for (const fn of listeners[ev.type] || []) fn(ev); return true },
  }
  const switched = []
  const window = { document, ProjectMenu: { switchTo: p => switched.push(plain(p)) } }
  vm.runInContext(read('detect-add.js'), vm.createContext({ window, document }))
  const action = detail => document.dispatchEvent({ type: 'notify:action', detail })

  action(plain({ label: 'Switch', kind: 'event', name: 'switch-project', id: 'odyssey', projectName: 'Odyssey' }))
  assert.deepEqual(switched, [{ id: 'odyssey', name: 'Odyssey' }])
  action({ label: 'Add as project', kind: 'event', name: 'detect-add', key: 'c:/w/odyssey' })
  action({ kind: 'event', name: 'switch-project' }) // no id: nothing to switch to
  action(undefined)
  assert.deepEqual(switched, [{ id: 'odyssey', name: 'Odyssey' }], 'none of those switches')
})

test('detect-add.js loads before detect-watch.js, detect.css after projects.css, both checked; the Project menu exposes switchTo', () => {
  const html = read('index.html')
  const at = s => html.indexOf(s)
  assert.ok(at('<script src="detect-add.js"></script>') > 0)
  assert.ok(at('<script src="detect-add.js"></script>') < at('<script src="detect-watch.js"></script>'))
  assert.ok(at('<link rel="stylesheet" href="detect.css">') > at('<link rel="stylesheet" href="projects.css">'))
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'))
  assert.match(pkg.checkList, /node --check public\/detect-add\.js/)
  assert.match(read('project-menu.js'), /window\.ProjectMenu\.switchTo = switchTo/)
})

// ═══ orch-cards.js ═══

test('one card per orchestration: this dashboard first, its account, agents with busy dots, offline ones dimmed', () => {
  const C = load('orch-cards.js').OrchCards
  const html = C.cardsHtml([
    { key: 'f', name: 'Flinki', current: true, projectId: 'flinki-v2', online: true, ide: 'Antigravity', agents: [{ name: 'Master', status: 'busy' }, { name: 'QA', status: 'idle' }], busy: 1, account: { name: 'Me', email: 'me@x.com' } },
    { key: 'o', name: 'Odyssey', current: false, projectId: null, online: true, ide: 'Antigravity', agents: [{ name: 'Master', status: 'idle' }], busy: 0, account: { name: 'Two', email: 'two@x.com' } },
    { key: 'z', name: 'Old <b>', current: false, projectId: 'old', online: false, lastSeen: '2026-11-27T10:00:00.000Z', agents: [], busy: 0, account: null },
  ])
  assert.ok(html.indexOf('Flinki') < html.indexOf('Odyssey'))
  assert.match(html, /This dashboard/)
  assert.match(html, /data-usage-key="f"/)
  assert.match(html, /class="oc-dot busy"/)
  assert.match(html, /data-oc-add="o"/)
  assert.match(html, /data-oc-switch="old"/)
  assert.match(html, /class="oc-card offline"/)
  assert.ok(!html.includes('<b>'))
})

test('an offline card says for how long in the one short form (Shell.ago), and just offline with no readable time', () => {
  const C = load('shell.js', 'orch-cards.js').OrchCards
  const card = lastSeen => C.cardsHtml([{ key: 'z', name: 'Old', online: false, lastSeen, agents: [] }])
  assert.match(card(new Date(Date.now() - 3 * 86400_000 - 60_000).toISOString()), /<span class="oc-state">offline · 3d<\/span>/)
  assert.match(card(undefined), /<span class="oc-state">offline<\/span>/)
  assert.match(card('not a time'), /<span class="oc-state">offline<\/span>/)
})

test('no orchestration running: no row at all', () => {
  assert.equal(load('orch-cards.js').OrchCards.cardsHtml([]), '')
})

test('the Agents page has the row above its brief', () => {
  const js = read('agents-page.js')
  assert.match(js, /id="plOrchs"/)
  assert.match(js, /OrchCards\?*\.create\(/)
})

test('the row is the first thing in the Agents page main column, hidden until there is a card', () => {
  assert.match(read('agents-page.js'), /<div class="pl-main">\s*<section class="oc-row" id="plOrchs" aria-label="Orchestrations on this machine" hidden><\/section>/)
})

/**
 * orch-cards.js create() on a stand-in page: a row element that counts its innerHTML writes, turns each card button
 * in what was written into a stand-in button (its dataset, and focus()), and takes one click listener; a document that
 * records its listeners and its activeElement; DetectWatch.last() answering `first`; DetectAdd and ProjectMenu that
 * record what they were asked to open or switch to, the menu data() answering `menu` (null: /api/projects not read
 * yet); click(attr, value) for a button press and focus(attr, value) to put focus on a card button.
 */
const camel = attr => attr.replace(/-(\w)/g, (_, c) => c.toUpperCase())
function cardsPage({ first, menu = null }) {
  const listeners = {}
  const document = {
    activeElement: null,
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    dispatchEvent: ev => { for (const fn of listeners[ev.type] || []) fn(ev); return true },
  }
  const seen = { opened: [], switched: [] }
  let onClick = null
  let html = ''
  const button = (attr, value) => { const b = { dataset: { [camel(attr)]: value }, focus: () => { document.activeElement = b } }; return b }
  const el = {
    hidden: true,
    writes: 0,
    buttons: [],
    get innerHTML() { return html },
    set innerHTML(v) {
      html = v
      el.writes++
      el.buttons = [...v.matchAll(/data-(usage-key|oc-switch|oc-add)="([^"]*)"/g)].map(([, a, value]) => button(a, value))
    },
    querySelectorAll: () => el.buttons,
    contains: n => el.buttons.includes(n),
    addEventListener: (type, fn) => { if (type === 'click') onClick = fn },
  }
  const window = {
    document,
    DetectWatch: { last: () => first },
    DetectAdd: { open: o => seen.opened.push(o?.key) },
    ProjectMenu: { data: () => menu, switchTo: p => seen.switched.push(plain(p)) },
  }
  vm.runInContext(read('orch-cards.js'), vm.createContext({ window, document }))
  window.OrchCards.create(el)
  const detected = orchestrations => document.dispatchEvent({ type: 'detected', detail: { orchestrations, seq: 1 } })
  const click = (attr, value) => onClick({ target: { closest: sel => (sel === `[data-${attr}]` ? { dataset: { [camel(attr)]: value } } : null) } })
  const focus = (attr, value) => el.buttons.find(b => b.dataset[camel(attr)] === value).focus()
  return { el, seen, document, detected, click, focus }
}

test('the row paints the last poll at once, redraws on every detected event, and hides when nothing is running', () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true, agents: [] }
  const page = cardsPage({ first: { orchestrations: [odyssey], seq: 1 } })
  assert.match(page.el.innerHTML, /Odyssey/)
  assert.equal(page.el.hidden, false)
  page.detected([{ ...odyssey, name: 'Odyssey Two' }])
  assert.match(page.el.innerHTML, /Odyssey Two/)
  page.detected([])
  assert.equal(page.el.innerHTML, '')
  assert.equal(page.el.hidden, true)
})

test('a poll with nothing new leaves the row alone: the same list twice writes the html once', () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true, agents: [{ name: 'Master', status: 'idle' }] }
  const page = cardsPage({ first: { orchestrations: [odyssey], seq: 1 } })
  assert.equal(page.el.writes, 1)
  page.detected([{ ...odyssey }])
  page.detected([{ ...odyssey, agents: [{ name: 'Master', status: 'idle' }] }])
  assert.equal(page.el.writes, 1, 'not rewritten, so focus and the screen reader place stay where they were')
  page.detected([{ ...odyssey, agents: [{ name: 'Master', status: 'busy' }] }])
  assert.equal(page.el.writes, 2, 'a real change is painted')
})

test('a changed list keeps focus on the same card button, matched by its key, project or folder, and never takes it from elsewhere', () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true, agents: [] }
  const old = { key: 'c:/w/old', name: 'Old', projectId: 'old', online: true, agents: [] }
  const page = cardsPage({ first: { orchestrations: [odyssey, old], seq: 1 } })
  const inRow = () => page.el.buttons.includes(page.document.activeElement)

  page.focus('oc-add', odyssey.key)
  page.detected([odyssey, { ...old, online: false }])
  assert.ok(inRow(), 'focus is on a button of the new html')
  assert.equal(page.document.activeElement.dataset.ocAdd, odyssey.key)

  page.focus('usage-key', old.key)
  page.detected([{ ...odyssey, name: 'Odyssey Two' }, old])
  assert.ok(inRow())
  assert.equal(page.document.activeElement.dataset.usageKey, old.key)

  page.focus('oc-switch', 'old')
  page.detected([{ ...odyssey, ide: 'Antigravity' }, { ...old, ide: 'Antigravity' }])
  assert.ok(inRow())
  assert.equal(page.document.activeElement.dataset.ocSwitch, 'old')

  page.detected([odyssey]) // its card is gone: nothing to put focus back on
  assert.ok(!inRow())

  const elsewhere = { dataset: { usageKey: odyssey.key } } // the Project menu, say: not in the row
  page.document.activeElement = elsewhere
  page.detected([{ ...odyssey, name: 'Odyssey Three' }])
  assert.equal(page.document.activeElement, elsewhere, 'focus outside the row stays put')
})

test('Add as project opens the dialog for that orchestration; Switch goes to the Project menu entry, or names the card when the menu has none', () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true, agents: [] }
  const old = { key: 'c:/w/old', name: 'Old', projectId: 'old', online: false, agents: [] }
  const fresh = { key: 'c:/w/fresh', name: 'Fresh', projectId: 'fresh', online: true, agents: [] }
  const page = cardsPage({ first: { orchestrations: [odyssey, old, fresh], seq: 1 }, menu: { current: { id: 'flinki', name: 'Flinki' }, projects: [{ id: 'old', name: 'Old project' }] } })
  page.click('oc-add', odyssey.key)
  assert.deepEqual(page.seen.opened, [odyssey.key])
  page.click('oc-switch', 'old')
  page.click('oc-switch', 'fresh') // added after the menu last read /api/projects: the card names it
  page.click('usage-key', odyssey.key) // the name only opens the usage card (project-usage.js)
  assert.deepEqual(page.seen.switched, [{ id: 'old', name: 'Old project' }, { id: 'fresh', name: 'Fresh' }])
  assert.deepEqual(page.seen.opened, [odyssey.key])

  const cold = cardsPage({ first: { orchestrations: [old], seq: 1 } }) // the Project menu has not read /api/projects yet
  cold.click('oc-switch', 'old')
  assert.deepEqual(cold.seen.switched, [{ id: 'old', name: 'Old' }], 'Switch still switches')
})

test('with its IDE closed, the orchestration of the running project is still This dashboard, never a Switch to itself', () => {
  const C = load('orch-cards.js').OrchCards
  const mine = { key: 'f', name: 'Flinki', current: false, projectId: 'flinki', online: false, agents: [] }
  const html = C.cardsHtml([mine], 'flinki')
  assert.match(html, /<span class="oc-tag">This dashboard<\/span>/)
  assert.ok(!html.includes('data-oc-switch'), 'no Switch to the project already running')
  assert.match(html, /class="oc-card offline current"/)
  assert.match(C.cardsHtml([mine]), /data-oc-switch="flinki"/, 'no running project known: Switch, as before')
  assert.match(C.cardsHtml([{ ...mine, projectId: null }], null), /data-oc-add="f"/, 'no project on either side is not a match')

  const page = cardsPage({ first: { orchestrations: [mine], seq: 1 }, menu: { current: { id: 'flinki', name: 'Flinki' }, projects: [{ id: 'flinki', name: 'Flinki' }] } })
  assert.match(page.el.innerHTML, /This dashboard/, 'create() reads the running project from the Project menu')
})

test('in its first minute offline a card says just offline, never offline · now', () => {
  const C = load('shell.js', 'orch-cards.js').OrchCards
  const html = C.cardsHtml([{ key: 'z', name: 'Old', online: false, lastSeen: new Date(Date.now() - 20_000).toISOString(), agents: [] }])
  assert.match(html, /<span class="oc-state">offline<\/span>/)
  assert.ok(!html.includes('now'))
})

test('orch-cards.js loads right after detect-watch.js and is in npm run check; detect.css uses only tokens styles.css defines', () => {
  assert.match(read('index.html'), /<script src="detect-watch\.js"><\/script>\r?\n<script src="orch-cards\.js"><\/script>/)
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'))
  assert.match(pkg.checkList, /node --check public\/orch-cards\.js/)
  const css = read('detect.css')
  assert.match(css, /\.oc-sr \{/)
  const defined = new Set(read('styles.css').match(/--[a-z0-9-]+(?=\s*:)/g))
  for (const [, token] of css.matchAll(/var\((--[a-z0-9-]+)/g)) assert.ok(defined.has(token), `${token} is defined in styles.css`)
})

// ═══ project-usage.js ═══

test('the usage card: account, session and weekly use with their resets, and when it was read', () => {
  // the read time is the one short form, Shell.ago: copy.test.mjs bans a past time spelled out by hand
  const U = load('shell.js', 'project-usage.js').ProjectUsage
  const now = Date.parse('2026-11-28T10:00:00.000Z')
  const html = U.cardHtml({ name: 'Odyssey', online: true, ide: 'Antigravity', account: { name: 'Me', email: 'me@x.com', org: 'Org' }, usage: { session: { pct: 48, resetsAt: '2026-11-28T12:30:00.000Z' }, week: { pct: 22, resetsAt: '2026-12-01T00:00:00.000Z' }, fetchedAt: '2026-11-28T09:58:00.000Z' } }, now)
  assert.match(html, /me@x\.com/)
  assert.match(html, /Session[^<]*<\/span><span[^>]*>48%/)
  assert.match(html, /Weekly[^<]*<\/span><span[^>]*>22%/)
  assert.match(html, /resets in 2 h 30 min/)
  assert.match(html, /resets in 2 days/)
  assert.match(html, />read 2m</)
  assert.match(html, /role="tooltip"/)
})

test('no usage cached for this account: the card says so instead of showing zero', () => {
  const U = load('project-usage.js').ProjectUsage
  const html = U.cardHtml({ name: 'X', online: true, account: { email: 'me@x.com' }, usage: null }, Date.now())
  assert.match(html, /No usage read yet for this account/)
  assert.doesNotMatch(html, /0%/)
})

test('figures read more than 5 hours ago say they may be out of date and how to refresh them', () => {
  const U = load('shell.js', 'project-usage.js').ProjectUsage
  const now = Date.parse('2026-11-28T10:00:00.000Z')
  const card = hoursAgo => U.cardHtml({ name: 'X', online: true, account: { email: 'me@x.com' }, usage: { session: { pct: 10, resetsAt: null }, week: null, fetchedAt: new Date(now - hoursAgo * 3600_000).toISOString() } }, now)
  const stale = card(5 + 1 / 60)
  assert.match(stale, />read 5h</)
  assert.match(stale, /These figures are over 5 hours old, so they may be out of date\. Run \/usage in Claude Code to refresh\./)
  assert.doesNotMatch(card(5 - 1 / 60), /out of date|Run \/usage/, 'under 5 hours: no note')
  assert.doesNotMatch(U.cardHtml({ name: 'X', online: true, account: null, usage: { session: null, week: null, fetchedAt: null } }, now), /out of date/, 'no read time: no note')
  assert.ok(!stale.includes('—'), 'no em dash')
})

test('an offline orchestration says its usage shows while its IDE is open, not that none was read', () => {
  const U = load('project-usage.js').ProjectUsage
  const html = U.cardHtml({ name: 'Odyssey', online: false, account: { email: 'me@x.com' }, usage: null }, Date.now())
  assert.match(html, /Usage shows while its IDE is open\./)
  assert.doesNotMatch(html, /No usage read yet/)
})

test('a figure read before its reset says it has reset since, a limit with no figure says so, and every value is escaped', () => {
  const U = load('shell.js', 'project-usage.js').ProjectUsage
  const now = Date.parse('2026-11-28T10:00:00.000Z')
  const html = U.cardHtml({ name: 'Old <b>', online: false, account: { name: '<i>Me', email: 'me@x.com', org: 'A&B' }, usage: { session: { pct: 91, resetsAt: '2026-11-28T09:00:00.000Z' }, week: null, fetchedAt: '2026-11-27T10:00:00.000Z' } }, now)
  assert.match(html, /Session<\/span><span class="pu-pct">91%<\/span><span class="pu-reset">reset since it was read<\/span>/)
  assert.doesNotMatch(html, /resets in/, 'never resets in 0 min')
  assert.match(html, /Weekly<\/span><span class="pu-pct">no figure<\/span>/)
  assert.match(html, />read 1d</)
  assert.match(html, /Old &lt;b&gt; · offline/)
  assert.ok(!html.includes('Old <b>') && !html.includes('<i>'), html)
  assert.match(html, /<b>&lt;i&gt;Me<\/b>/)
  assert.match(html, /A&amp;B/)
  assert.ok(!html.includes('—'), 'no em dash')
})

test('find: by orchestration key, or by project id for the rail project menu', () => {
  const U = load('project-usage.js').ProjectUsage
  const list = [{ key: 'c:/w/f', projectId: 'flinki-v2' }, { key: 'c:/w/o', projectId: null }]
  assert.equal(U.find(list, { key: 'c:/w/o' }).key, 'c:/w/o')
  assert.equal(U.find(list, { project: 'flinki-v2' }).key, 'c:/w/f')
  assert.equal(U.find(list, { project: 'nope' }), null)
  assert.equal(U.find(list, {}), null, 'no key and no project matches nothing, not the one with no project')
  assert.equal(U.find(undefined, { key: 'c:/w/o' }), null)
})

test('the rail project names carry their project id for the hover card', () => {
  assert.match(read('project-menu.js'), /data-usage-project=/)
  const M = load('project-menu.js').ProjectMenu
  const data = { current: { id: 'flinki-v2', name: 'Flinki v2' }, projects: [{ id: 'flinki-v2', name: 'Flinki v2', current: true, repo: 'c:/w/f' }, { id: 'o"dd', name: 'Odd', current: false, repo: 'c:/w/o' }] }
  assert.match(M.buttonHtml(data), /data-usage-project="flinki-v2"><span class="pm-name">Flinki v2<\/span>/, 'on the line holding the name')
  assert.doesNotMatch(M.buttonHtml({ current: { name: 'Project' }, projects: [] }), /data-usage-project/, 'no project read yet: nothing to look up')
  const menu = M.menuHtml(data)
  assert.match(menu, /<span class="pm-item-name" data-usage-project="flinki-v2">Flinki v2<\/span>/)
  assert.match(menu, /<span class="pm-item-name" data-usage-project="o&quot;dd">Odd<\/span>/, 'escaped')
})

/**
 * project-usage.js on a stand-in page. Elements are a small tree made by page.el({ tag, data, role, box, kids }):
 * each has a dataset, attributes, a box on screen, and closest, querySelector, matches and contains that WALK the
 * tree for exactly the selectors project-usage.js uses (an unknown selector throws), so a lookup that goes the wrong
 * way finds nothing, as in a browser. page.put(...trees) puts trees on the page (page.tops); a node is connected
 * while its top is on the page. The document records each listener with its phase and dispatches the capture ones,
 * then page.own[type] (the target's own listener, which may stopPropagation as project-menu.js does on Escape),
 * then the bubbling ones unless stopped. elementFromPoint gives the deepest connected node whose box holds the point.
 * hover, leave, focus and blur send the events a browser would, with the pointer at the middle of the box. focus is
 * keyboard focus (the node matches :focus-visible) unless { mouse: true }, as a click that focuses a button.
 * detected(list, repaint?) sends the poll event with `repaint` run by a LATER listener (orch-cards.js repaints in its
 * own listener, added after this file loads), then lets the microtasks run. A card holds the cardHtml string.
 */
const SELECT = {
  '[data-usage-key]': n => n.dataset.usageKey !== undefined,
  '[data-usage-project]': n => n.dataset.usageProject !== undefined,
  '[role="menu"]': n => n.role === 'menu',
  button: n => n.tag === 'button',
  ':focus-visible': n => n.focusVisible === true,
  '[aria-modal="true"]': n => n.attrs['aria-modal'] === 'true',
}
const matches = (n, sel) => sel.split(',').some(s => {
  if (!SELECT[s.trim()]) throw new Error(`the stand-in page has no selector ${s}`)
  return SELECT[s.trim()](n)
})
const BOX = { left: 100, top: 40, bottom: 60, width: 80, height: 20 }
const NO_BOX = { left: 0, top: 0, bottom: 0, width: 0, height: 0 }

function usagePage({ first, height = 800 }) {
  const listeners = []
  const page = { tops: [], cards: [], own: {} }
  const nodes = () => page.tops.flatMap(function walk(n) { return [n, ...n.kids.flatMap(walk)] })
  const document = {
    activeElement: null,
    addEventListener: (type, fn, opts) => listeners.push({ type, fn, capture: opts === true || !!opts?.capture }),
    dispatchEvent: ev => {
      let stopped = false
      ev.stopPropagation = () => { stopped = true }
      const run = capture => listeners.filter(l => l.type === ev.type && l.capture === capture).forEach(l => l.fn(ev))
      run(true)
      page.own[ev.type]?.(ev)
      if (!stopped) run(false)
      return true
    },
    querySelectorAll: sel => nodes().filter(n => matches(n, sel)),
    elementFromPoint: (x, y) => nodes().filter(({ box: b }) => b.width && x >= b.left && x < b.left + b.width && y >= b.top && y < b.bottom).pop() || null,
    createElement: () => {
      const holder = {}
      Object.defineProperty(holder, 'innerHTML', {
        set: html => {
          const card = { html, style: {}, offsetWidth: 260, offsetHeight: 150, remove: () => { page.cards = page.cards.filter(c => c !== card) } }
          holder.firstElementChild = card
        },
      })
      return holder
    },
    body: { append: card => page.cards.push(card) },
  }
  const window = { document, innerWidth: 1200, innerHeight: height, DetectWatch: { last: () => first } }
  vm.runInContext(read('project-usage.js'), vm.createContext({ window, document }))

  page.el = ({ tag = 'span', data = {}, role = null, box = NO_BOX, kids = [] } = {}) => {
    const n = { tag, role, box, kids, parent: null, dataset: {}, attrs: {} }
    for (const [k, v] of Object.entries(data)) n.dataset[camel(k)] = v
    for (const k of kids) k.parent = n
    n.getBoundingClientRect = () => n.box
    n.setAttribute = (k, v) => { n.attrs[k] = v }
    n.removeAttribute = k => { delete n.attrs[k] }
    n.matches = sel => matches(n, sel)
    n.closest = sel => { for (let m = n; m; m = m.parent) if (matches(m, sel)) return m; return null }
    n.querySelector = sel => { for (const k of n.kids) { const f = matches(k, sel) ? k : k.querySelector(sel); if (f) return f } return null }
    n.contains = o => { for (let m = o; m; m = m.parent) if (m === n) return true; return false }
    Object.defineProperty(n, 'isConnected', { get: () => { let m = n; while (m.parent) m = m.parent; return page.tops.includes(m) } })
    return n
  }
  page.put = (...trees) => { page.tops.push(...trees); return trees[0] }
  /** An orchestration card name (orch-cards.js): a button that is itself the name. */
  page.name = (key, box = BOX) => page.put(page.el({ tag: 'button', data: { 'usage-key': key }, box }))
  page.send = (type, ev) => document.dispatchEvent({ type, ...ev })
  page.hover = n => page.send('pointerover', { target: n, clientX: n.box.left + n.box.width / 2, clientY: n.box.top + n.box.height / 2 })
  page.leave = n => page.send('pointerout', { target: n, relatedTarget: null })
  page.focus = (n, { mouse = false } = {}) => { document.activeElement = n; n.focusVisible = !mouse; page.send('focusin', { target: n }) }
  page.blur = n => { page.send('focusout', { target: n }); n.focusVisible = false; document.activeElement = null }
  page.document = document
  page.detected = async (orchestrations, repaint) => {
    const later = { type: 'detected', fn: () => repaint?.(), capture: false }
    listeners.push(later)
    document.dispatchEvent({ type: 'detected', detail: { orchestrations, seq: 2 } })
    listeners.splice(listeners.indexOf(later), 1)
    await settle()
  }
  return page
}

const usageOf = (name, pct) => ({ key: `c:/w/${name.toLowerCase()}`, name, projectId: name.toLowerCase(), online: true, account: { email: `${name}@x.com` }, usage: { session: { pct, resetsAt: null }, week: null, fetchedAt: null } })

test('hovering a name shows its card under it, described by it; leaving it and Escape hide it', () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const name = page.name(odyssey.key)
  page.hover(name)
  assert.equal(page.cards.length, 1)
  assert.match(page.cards[0].html, /48%/)
  assert.equal(name.attrs['aria-describedby'], 'puCard')
  assert.deepEqual(plain(page.cards[0].style), { left: '100px', top: '66px' })
  page.hover(name)
  assert.equal(page.cards.length, 1, 'moving within the name draws no second card')
  page.leave(name)
  assert.equal(page.cards.length, 0)
  assert.equal(name.attrs['aria-describedby'], undefined)

  page.hover(name)
  page.send('keydown', { key: 'Escape' })
  assert.equal(page.cards.length, 0)
  assert.equal(name.attrs['aria-describedby'], undefined)

  page.hover(page.put(page.el({ data: { 'usage-project': 'nope' }, box: BOX })))
  assert.equal(page.cards.length, 0, 'nothing detected for that project: no card')
})

test('focusing an orchestration card name shows its card, described by it; blur hides it', () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const name = page.name(odyssey.key)
  page.focus(name)
  assert.equal(page.cards.length, 1)
  assert.equal(name.attrs['aria-describedby'], 'puCard')
  page.blur(name)
  assert.equal(page.cards.length, 0)
  assert.equal(name.attrs['aria-describedby'], undefined)
})

test('a click that focuses a name opens no card: only keyboard focus (:focus-visible) does', () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const name = page.name(odyssey.key)
  page.focus(name, { mouse: true })
  assert.equal(page.cards.length, 0, 'clicked: no card left behind when the pointer goes')
  assert.equal(name.attrs['aria-describedby'], undefined)
  page.blur(name)

  // the pointer opened it, then the click focused the name: it is still the pointer card, so leaving hides it
  page.hover(name)
  page.focus(name, { mouse: true })
  page.leave(name)
  assert.equal(page.cards.length, 0)
  page.blur(name)

  // the Project menu closed with the mouse: project-menu.js puts focus back on the rail button by script
  const line = page.el({ data: { 'usage-project': 'odyssey' }, box: { left: 52, top: 14, bottom: 32, width: 120, height: 18 } })
  const button = page.put(page.el({ tag: 'button', box: { left: 8, top: 8, bottom: 56, width: 200, height: 48 }, kids: [line] }))
  page.focus(button, { mouse: true })
  assert.equal(page.cards.length, 0, 'no card under the rail name, nor over the Switching to screen')
  page.blur(button)

  page.focus(button)
  assert.equal(page.cards.length, 1, 'keyboard focus, or focus put back after a key, still shows it')
  assert.equal(button.attrs['aria-describedby'], 'puCard')
})

test('the rail Project button: focus finds the name inside it, the card hangs under that name, and the button is described by it', () => {
  const page = usagePage({ first: { orchestrations: [usageOf('Odyssey', 48)], seq: 1 } })
  const line = page.el({ data: { 'usage-project': 'odyssey' }, box: { left: 52, top: 14, bottom: 32, width: 120, height: 18 }, kids: [page.el({ box: { left: 52, top: 14, bottom: 32, width: 90, height: 18 } })] })
  const button = page.put(page.el({ tag: 'button', box: { left: 8, top: 8, bottom: 56, width: 200, height: 48 }, kids: [page.el({ kids: [line] })] }))
  page.focus(button)
  assert.equal(page.cards.length, 1)
  assert.deepEqual(plain(page.cards[0].style), { left: '52px', top: '38px' }, 'under the name, not the whole button')
  assert.equal(button.attrs['aria-describedby'], 'puCard', 'the focused button is what a screen reader reads')
  assert.equal(line.attrs['aria-describedby'], undefined)
  page.blur(button)
  assert.equal(page.cards.length, 0)
  assert.equal(button.attrs['aria-describedby'], undefined)

  page.focus(button)
  assert.equal(page.cards.length, 1)
  // project-menu.js paintButton rewrites the inside of the button while the button keeps focus
  const repainted = page.el({ data: { 'usage-project': 'odyssey' }, box: line.box })
  button.kids[0] = page.el({ kids: [repainted] })
  button.kids[0].parent = button
  page.blur(button)
  assert.equal(page.cards.length, 0, 'blur still hides it after the name inside was redrawn')
  assert.equal(button.attrs['aria-describedby'], undefined)

  repainted.box = NO_BOX // a window under 720 px: the rail label is not drawn
  page.focus(button)
  assert.equal(page.cards.length, 0, 'no name on screen: no card, never one in the top corner')
})

test('a focused Project menu row does not open the card; hovering its name still does', () => {
  const page = usagePage({ first: { orchestrations: [usageOf('Odyssey', 48)], seq: 1 } })
  const name = page.el({ data: { 'usage-project': 'odyssey' }, box: BOX })
  const row = page.el({ tag: 'button', box: { left: 90, top: 34, bottom: 70, width: 220, height: 36 }, kids: [page.el({ kids: [name] })] })
  page.put(page.el({ role: 'menu', kids: [row] }))
  page.focus(row)
  assert.equal(page.cards.length, 0, 'arrowing through the menu covers no rows')
  assert.equal(row.attrs['aria-describedby'], undefined)
  page.hover(name)
  assert.equal(page.cards.length, 1, 'hover only')
})

test('Escape inside the open Project menu hides the card: the menu stops it, so the card listens in the capture phase', () => {
  const page = usagePage({ first: { orchestrations: [usageOf('Odyssey', 48)], seq: 1 } })
  const name = page.el({ data: { 'usage-project': 'odyssey' }, box: BOX })
  const row = page.el({ tag: 'button', kids: [name] })
  page.put(page.el({ role: 'menu', kids: [row] }))
  page.hover(name)
  page.own.keydown = e => { if (e.key === 'Escape') e.stopPropagation() } // project-menu.js closing the menu
  page.send('keydown', { key: 'Escape', target: row })
  assert.equal(page.cards.length, 0)
  assert.equal(name.attrs['aria-describedby'], undefined)
})

test('the pointer leaving does not hide a card that focus opened while its button still has focus', () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const name = page.name(odyssey.key)
  page.focus(name)
  page.hover(name)
  page.leave(name)
  assert.equal(page.cards.length, 1, 'still focused: still shown')
  assert.equal(name.attrs['aria-describedby'], 'puCard')
  page.blur(name)
  assert.equal(page.cards.length, 0)

  const line = page.el({ data: { 'usage-project': 'odyssey' }, box: { left: 52, top: 14, bottom: 32, width: 120, height: 18 } })
  const button = page.put(page.el({ tag: 'button', box: { left: 8, top: 8, bottom: 56, width: 200, height: 48 }, kids: [line] }))
  page.focus(button)
  page.hover(line)
  page.leave(line)
  assert.equal(page.cards.length, 1, 'the rail button too')
  assert.equal(button.attrs['aria-describedby'], 'puCard')
})

test('a name near the bottom of the window gets its card above it, and never past the right edge', () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 }, height: 700 })
  page.hover(page.name(odyssey.key, { left: 1100, top: 640, bottom: 660, width: 80, height: 20 }))
  assert.deepEqual(plain(page.cards[0].style), { left: '932px', top: '484px' })
})

test('a repaint that replaces the name under the pointer keeps the card open, on the new name, with the new figures', async () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const old = page.name(odyssey.key)
  page.hover(old)
  const next = page.el({ tag: 'button', data: { 'usage-key': odyssey.key }, box: { left: 110, top: 38, bottom: 62, width: 80, height: 24 } })

  await page.detected([usageOf('Odyssey', 63)], () => { page.tops = [next] })
  assert.equal(page.cards.length, 1, 'still open')
  assert.match(page.cards[0].html, /63%/, 'the new figures')
  assert.doesNotMatch(page.cards[0].html, /48%/)
  assert.equal(next.attrs['aria-describedby'], 'puCard', 'described by the new name')
  assert.equal(old.attrs['aria-describedby'], undefined)
  assert.deepEqual(plain(page.cards[0].style), { left: '110px', top: '68px' }, 'under the new name')

  page.leave(next)
  assert.equal(page.cards.length, 0, 'leaving the new name hides it')
})

test('a poll that moves the name away from the pointer closes a card the pointer opened', async () => {
  const odyssey = usageOf('Odyssey', 48)
  const fresh = usageOf('Fresh', 10)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const old = page.name(odyssey.key)
  page.hover(old)
  // a new card came first: Odyssey moved down a row and Fresh is under the pointer now
  await page.detected([fresh, odyssey], () => { page.tops = [page.el({ tag: 'button', data: { 'usage-key': fresh.key }, box: BOX }), page.el({ tag: 'button', data: { 'usage-key': odyssey.key }, box: { ...BOX, top: 200, bottom: 220 } })] })
  assert.equal(page.cards.length, 0, 'no card left hanging under a name the pointer never entered')

  page.hover(page.tops[1])
  await page.detected([odyssey], () => { page.tops = [page.el({ tag: 'button', data: { 'usage-key': odyssey.key }, box: { ...BOX, top: 400, bottom: 420 } })] })
  assert.equal(page.cards.length, 0, 'nothing under the pointer any more')
})

test('on a poll, a card focus opened refreshes while focus stays on its name, and closes once focus is no longer there', async () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const name = page.name(odyssey.key)
  page.focus(name)
  await page.detected([usageOf('Odyssey', 63)])
  assert.match(page.cards[0].html, /63%/)
  assert.equal(name.attrs['aria-describedby'], 'puCard')

  // its card left the row: focus fell to the page, and a browser sends no focusout for a removed element
  await page.detected([odyssey], () => { page.tops = []; page.document.activeElement = null })
  assert.equal(page.cards.length, 0)
  assert.equal(name.attrs['aria-describedby'], undefined)

  const line = page.el({ data: { 'usage-project': 'odyssey' }, box: { left: 52, top: 14, bottom: 32, width: 120, height: 18 } })
  const button = page.put(page.el({ tag: 'button', box: { left: 8, top: 8, bottom: 56, width: 200, height: 48 }, kids: [line] }))
  page.focus(button)
  await page.detected([usageOf('Odyssey', 70)])
  assert.match(page.cards[0].html, /70%/, 'the rail button keeps its card across a poll')
  assert.equal(button.attrs['aria-describedby'], 'puCard')
  assert.equal(line.attrs['aria-describedby'], undefined)
})

test('a poll that keeps the same name under the pointer refreshes its figures in place', async () => {
  const page = usagePage({ first: { orchestrations: [usageOf('Odyssey', 48)], seq: 1 } })
  const name = page.put(page.el({ data: { 'usage-project': 'odyssey' }, box: BOX }))
  page.hover(name)
  await page.detected([usageOf('Odyssey', 50)])
  assert.equal(page.cards.length, 1)
  assert.match(page.cards[0].html, /50%/)
  assert.equal(name.attrs['aria-describedby'], 'puCard')
})

test('a name gone after a poll, one on the page but not on screen, or one whose orchestration is gone, hides the card', async () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  page.hover(page.name(odyssey.key))
  await page.detected([odyssey], () => { page.tops = [] })
  assert.equal(page.cards.length, 0, 'the row no longer has it')

  const again = page.name(odyssey.key)
  page.hover(again)
  again.box = NO_BOX // its menu closed: on the page, not on screen
  await page.detected([odyssey])
  assert.equal(page.cards.length, 0, 'never a card in the top corner')

  again.box = BOX
  page.hover(again)
  assert.equal(page.cards.length, 1)
  await page.detected([])
  assert.equal(page.cards.length, 0, 'nothing detected for it any more')
  assert.equal(again.attrs['aria-describedby'], undefined)
})

test('no card over an open modal that does not hold the name, such as the Switching to screen; one already open goes', async () => {
  const odyssey = usageOf('Odyssey', 48)
  const page = usagePage({ first: { orchestrations: [odyssey], seq: 1 } })
  const name = page.name(odyssey.key)
  const modal = (box = { left: 0, top: 0, bottom: 800, width: 1200, height: 800 }, kids = []) => {
    const m = page.el({ box, kids })
    m.attrs['aria-modal'] = 'true'
    return m
  }

  const hidden = page.put(modal(NO_BOX)) // a dialog kept on the page while closed (lightbox.js, palette.js)
  page.hover(name)
  assert.equal(page.cards.length, 1, 'a hidden modal blocks nothing')
  page.leave(name)

  const waitButton = page.el({ tag: 'button', box: { left: 500, top: 380, bottom: 410, width: 100, height: 30 } })
  const wait = page.put(modal(undefined, [waitButton]))
  page.hover(name)
  assert.equal(page.cards.length, 0, 'an open modal: no card')
  page.focus(name)
  assert.equal(page.cards.length, 0, 'nor by keyboard')
  assert.equal(name.attrs['aria-describedby'], undefined)
  page.blur(name)

  // a card open, then the Switching to screen opens and puts focus on its button by script
  page.tops = page.tops.filter(n => n !== wait)
  page.hover(name)
  assert.equal(page.cards.length, 1)
  page.put(wait)
  page.focus(waitButton, { mouse: true })
  assert.equal(page.cards.length, 0, 'the open card goes when focus moves into the modal')
  assert.equal(name.attrs['aria-describedby'], undefined)

  // a card focus opened, when a modal opens without moving focus: the next poll hides it
  page.tops = page.tops.filter(n => n !== wait)
  page.focus(name)
  assert.equal(page.cards.length, 1)
  page.put(wait)
  await page.detected([odyssey])
  assert.equal(page.cards.length, 0, 'gone on the next poll')
  page.blur(name)

  // a name inside the modal still gets its card
  page.tops = page.tops.filter(n => n !== wait && n !== hidden)
  const inner = page.el({ tag: 'button', data: { 'usage-key': odyssey.key }, box: { left: 300, top: 300, bottom: 320, width: 80, height: 20 } })
  page.put(modal(undefined, [inner]))
  page.hover(inner)
  assert.equal(page.cards.length, 1, 'the modal holds the name')
})

test('project-usage.js loads right after orch-cards.js, on the desktop page only, and is in npm run check', () => {
  assert.match(read('index.html'), /<script src="orch-cards\.js"><\/script>\r?\n<script src="project-usage\.js"><\/script>/)
  assert.ok(!read('phone.html').includes('project-usage'), 'never on the phone pages')
  const pkg = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'))
  assert.match(pkg.checkList, /node --check public\/project-usage\.js/)
  assert.match(read('detect.css'), /\.pu-card \{[^}]*position: fixed/)
})
