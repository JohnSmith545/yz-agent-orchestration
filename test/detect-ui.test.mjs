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

// ═══ detect-add.js ═══

test('Add as project posts the folder, its name and the orchestration to clone; the default clones this dashboard', () => {
  const A = load('detect-add.js').DetectAdd
  const orch = { key: 'c:/w/odyssey', name: 'Odyssey', folder: 'c:/w/odyssey' }
  assert.deepEqual(plain(A.body(orch, { name: ' Odyssey ', start: 'same' })), { name: 'Odyssey', repo: 'c:/w/odyssey', sessionCwdMatch: 'odyssey', start: 'same' })
  assert.deepEqual(plain(A.body(orch, { name: 'Ody', start: 'o1234abcd' })).start, 'o1234abcd')
})

test('the body takes the last part of a Windows folder as written, and falls back to the orchestration name and same', () => {
  const A = load('detect-add.js').DetectAdd
  const orch = { key: 'c:/work/odysseyapp', name: 'OdysseyApp', folder: 'C:\\Work\\OdysseyApp\\' }
  assert.deepEqual(plain(A.body(orch, {})), { name: 'OdysseyApp', repo: 'C:\\Work\\OdysseyApp\\', sessionCwdMatch: 'OdysseyApp', start: 'same' })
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
  assert.deepEqual(JSON.parse(calls[0].init.body), { name: 'Odyssey', repo: 'c:/w/odyssey', sessionCwdMatch: 'odyssey', start: 'same' })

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
 * orch-cards.js create() on a stand-in page: a row element that records its html and hidden flag and takes one
 * click listener, a document that records its listeners, DetectWatch.last() answering `first`, DetectAdd and
 * ProjectMenu that record what they were asked to open or switch to, and click(attr, value) for a button press.
 */
function cardsPage({ first, projects = [] }) {
  const listeners = {}
  const document = {
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    dispatchEvent: ev => { for (const fn of listeners[ev.type] || []) fn(ev); return true },
  }
  const seen = { opened: [], switched: [] }
  let onClick = null
  const el = { innerHTML: '', hidden: true, addEventListener: (type, fn) => { if (type === 'click') onClick = fn } }
  const window = {
    document,
    DetectWatch: { last: () => first },
    DetectAdd: { open: o => seen.opened.push(o?.key) },
    ProjectMenu: { data: () => ({ projects }), switchTo: p => seen.switched.push(p.id) },
  }
  vm.runInContext(read('orch-cards.js'), vm.createContext({ window, document }))
  window.OrchCards.create(el)
  const detected = orchestrations => document.dispatchEvent({ type: 'detected', detail: { orchestrations, seq: 1 } })
  const click = (attr, value) => onClick({ target: { closest: sel => (sel === `[data-${attr}]` ? { dataset: { [attr.replace(/-(\w)/g, (_, c) => c.toUpperCase())]: value } } : null) } })
  return { el, seen, detected, click }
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

test('Add as project opens the dialog for that orchestration; Switch switches only to a project the menu knows', () => {
  const odyssey = { key: 'c:/w/odyssey', name: 'Odyssey', projectId: null, online: true, agents: [] }
  const old = { key: 'c:/w/old', name: 'Old', projectId: 'old', online: false, agents: [] }
  const page = cardsPage({ first: { orchestrations: [odyssey, old], seq: 1 }, projects: [{ id: 'old', name: 'Old' }] })
  page.click('oc-add', odyssey.key)
  assert.deepEqual(page.seen.opened, [odyssey.key])
  page.click('oc-switch', 'old')
  assert.deepEqual(page.seen.switched, ['old'])
  page.click('oc-switch', 'gone') // not a project the menu read: nothing to switch to
  page.click('oc-name', 'x') // the name only opens the usage card (project-usage.js)
  assert.deepEqual(page.seen.switched, ['old'])
  assert.deepEqual(page.seen.opened, [odyssey.key])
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
