// test/detect-routes.test.mjs
// detect-routes.mjs: the scan on a timer and GET /api/detected, with its Host check, and never on the phone server;
// and the account cache that keeps a big ~/.claude.json from being re-read every 10 seconds.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeAccountCache, makeDetectRoute } from '../detect-routes.mjs'
import { writeState } from '../detect-store.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const O = (key, extra = {}) => ({ key, name: key, folder: `c:/w/${key}`, projectId: null, ide: null, current: false, agents: [{ name: 'Master', status: 'busy' }], busy: 1, account: { id: 'u', email: 'me@x.com', name: 'Me', org: null }, usage: { session: { pct: 48, resetsAt: null }, week: { pct: 22, resetsAt: null }, fetchedAt: null }, ...extra })

/** A detected.json path in a fresh temp folder, removed when the test ends. */
function tempFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dr-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, 'detected.json')
}
function setup(t, lists) {
  const file = tempFile(t)
  let i = 0
  let now = 1_000_000
  const route = makeDetectRoute({ scan: async () => lists[Math.min(i++, lists.length - 1)], file, now: () => (now += 20_000), port: 4317 })
  return { route, file }
}
function call(route, url, host = '127.0.0.1:4317') {
  return new Promise(resolve => {
    const res = { code: 0, body: '', writeHead(c) { this.code = c }, end(b) { this.body = b; resolve(this) } }
    route.handle({ method: 'GET', headers: { host } }, res, new URL(url, 'http://127.0.0.1:4317')).then(hit => { if (!hit) resolve(null) })
  })
}

test('the list carries live orchestrations with usage, and events after `since`', async (t) => {
  const { route } = setup(t, [[O('flinki')], [O('flinki'), O('odyssey')]])
  await route.tick()
  await route.tick()
  const r = await call(route, '/api/detected?since=0')
  assert.equal(r.code, 200)
  const j = JSON.parse(r.body)
  assert.deepEqual(j.orchestrations.map(o => o.key).sort(), ['flinki', 'odyssey'])
  assert.equal(j.orchestrations[0].usage.session.pct, 48)
  assert.deepEqual(j.events.map(e => `${e.kind}:${e.key}`), ['new:odyssey'])
  assert.equal(j.seq, 1)
})

test('without since, no events (a page that just opened does not replay old toasts)', async (t) => {
  const { route } = setup(t, [[O('flinki')], [O('flinki'), O('odyssey')]])
  await route.tick()
  await route.tick()
  const j = JSON.parse((await call(route, '/api/detected')).body)
  assert.deepEqual(j.events, [])
  assert.equal(j.seq, 1)
})

test('a since past the current seq (detected.json reset or broken) is no since: no events, the current seq', async (t) => {
  // reset: the page still holds seq 99 from before; it gets the current seq back and re-syncs from there
  const { route } = setup(t, [[O('flinki')], [O('flinki'), O('odyssey')]])
  await route.tick()
  await route.tick()
  let j = JSON.parse((await call(route, '/api/detected?since=99')).body)
  assert.deepEqual(j.events, [])
  assert.equal(j.seq, 1)
  // broken: a log that runs ahead of its own counter replays nothing to a since past the counter
  const file = tempFile(t)
  writeState(file, { v: 1, seq: 3, seen: {}, log: [{ seq: 7, at: new Date(0).toISOString(), kind: 'new', key: 'ghost', name: 'ghost' }] })
  const broken = makeDetectRoute({ scan: async () => [], file, port: 4317 })
  j = JSON.parse((await call(broken, '/api/detected?since=5')).body)
  assert.deepEqual(j.events, [])
  assert.equal(j.seq, 3)
})

test('an orchestration that went offline stays in the list, marked offline, without usage', async (t) => {
  const { route } = setup(t, [[O('flinki'), O('odyssey')], [O('flinki')], [O('flinki')]])
  await route.tick()
  await route.tick()
  await route.tick()
  const j = JSON.parse((await call(route, '/api/detected?since=0')).body)
  const od = j.orchestrations.find(o => o.key === 'odyssey')
  assert.equal(od.online, false)
  assert.equal(od.usage, undefined)
  assert.ok(j.events.some(e => e.kind === 'offline' && e.key === 'odyssey'))
})

test('a folder missed by one scan stays listed online with its last live data until the grace ends', async (t) => {
  // now moves 20 s a tick: scan 2 is 20 s after odyssey was last seen (inside the 30 s grace), scan 3 is 40 s after
  const { route } = setup(t, [[O('flinki'), O('odyssey')], [O('flinki')], [O('flinki')]])
  await route.tick()
  await route.tick()
  let j = JSON.parse((await call(route, '/api/detected?since=0')).body)
  assert.deepEqual(j.orchestrations.map(o => o.key), ['flinki', 'odyssey'], 'the live ones first, then the one missed by this scan')
  let od = j.orchestrations[1]
  assert.equal(od.online, true)
  assert.deepEqual(od.agents, [{ name: 'Master', status: 'busy' }])
  assert.equal(od.usage.session.pct, 48)
  assert.deepEqual(j.events, [], 'one missed scan is no event')
  await route.tick()
  j = JSON.parse((await call(route, '/api/detected?since=0')).body)
  od = j.orchestrations.find(o => o.key === 'odyssey')
  assert.equal(od.online, false)
  assert.deepEqual(od.agents, [])
  assert.equal(od.usage, undefined)
  assert.equal(j.orchestrations.filter(o => o.key === 'odyssey').length, 1, 'listed once, as offline')
})

test('a request for another Host is refused', async (t) => {
  const { route } = setup(t, [[O('flinki')]])
  await route.tick()
  const r = await call(route, '/api/detected', 'evil.example:4317')
  assert.equal(r.code, 403)
})

test('other paths are not this route', async (t) => {
  const { route } = setup(t, [[]])
  assert.equal(await route.handle({ method: 'GET', headers: { host: '127.0.0.1:4317' } }, {}, new URL('http://127.0.0.1:4317/api/pulse')), false)
})

test('a failing scan keeps the last list instead of marking everything offline', async (t) => {
  const file = tempFile(t)
  let n = 0
  const route = makeDetectRoute({ scan: async () => { if (n++) throw new Error('disk'); return [O('flinki')] }, file, now: () => 1_000_000 + n * 60_000, port: 4317 })
  await route.tick()
  await route.tick()
  const j = JSON.parse((await call(route, '/api/detected')).body)
  assert.equal(j.orchestrations[0].online, true)
})

test('a round that throws on the timer is skipped, never an unhandled rejection that stops the server', async (t) => {
  const file = tempFile(t)
  const route = makeDetectRoute({ scan: async () => [O('flinki')], file, now: () => { throw new Error('boom') }, port: 4317, everyMs: 5 })
  t.after(() => route.stop())
  const rejections = []
  const onRejection = e => rejections.push(e)
  process.on('unhandledRejection', onRejection)
  t.after(() => process.off('unhandledRejection', onRejection))
  route.start()
  await new Promise(resolve => setTimeout(resolve, 40))
  assert.deepEqual(rejections, [])
})

test('the account cache re-reads an account file only when its modified time changes', async () => {
  let mtimeMs = 100
  const stats = []
  const reads = []
  const cache = makeAccountCache({
    stat: async file => { stats.push(file); return { mtimeMs } },
    read: async dir => { reads.push(dir); return { account: { id: `u${reads.length}` }, usage: null } },
  })
  const dir = path.join(os.tmpdir(), 'no-such-claude-dir')
  const a = await cache(dir)
  const b = await cache(dir)
  assert.equal(reads.length, 1, 'the same modified time is not read again')
  assert.deepEqual(b, a)
  assert.equal(stats[0], path.join(dir, '.claude.json'), 'the file stat looks at is the account file of that folder')
  mtimeMs = 200
  const c = await cache(dir)
  assert.equal(reads.length, 2, 'a changed modified time is read again')
  assert.equal(c.account.id, 'u2')
  await cache(path.join(os.tmpdir(), 'another-claude-dir'))
  assert.equal(reads.length, 3, 'each Claude folder has its own entry')
})

test('the account cache falls back to reading when stat fails, and keeps nothing from that round', async () => {
  let fail = true
  let reads = 0
  const cache = makeAccountCache({
    stat: async () => { if (fail) throw new Error('ENOENT'); return { mtimeMs: 5 } },
    read: async () => ({ account: { id: `u${++reads}` }, usage: null }),
  })
  const dir = path.join(os.tmpdir(), 'no-such-claude-dir')
  assert.equal((await cache(dir)).account.id, 'u1')
  assert.equal((await cache(dir)).account.id, 'u2', 'no stat, no cache: every round reads')
  fail = false
  assert.equal((await cache(dir)).account.id, 'u3')
  assert.equal((await cache(dir)).account.id, 'u3')
})

test('the phone server never serves it, and the server wires it in', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(HERE, '..', 'phone-server.mjs'), 'utf8'), /detected/)
  const server = fs.readFileSync(path.join(HERE, '..', 'server.mjs'), 'utf8')
  assert.match(server, /makeDetectRoute\(/)
  assert.match(server, /makeAccountCache\(/)
  assert.match(server, /detectRoute\.handle\(/)
  assert.match(server, /detectRoute\.start\(\)/)
})

test('an offline card that is not a project is listed only within 7 days of when it was last seen; a project always', async (t) => {
  const DAY = 86_400_000
  const NOW = 100 * DAY
  const file = tempFile(t)
  const entry = (lastSeen, projectId = null) => ({ name: 'x', folder: 'c:/w/x', projectId, ide: null, firstSeen: 'x', lastSeen, online: false, account: null })
  writeState(file, { v: 1, seq: 0, log: [], seen: { recent: entry(NOW - 6 * DAY), old: entry(NOW - 8 * DAY), project: entry(NOW - 20 * DAY, 'flinki-v2') } })
  const route = makeDetectRoute({ scan: async () => [], file, now: () => NOW, port: 4317 })
  const j = JSON.parse((await call(route, '/api/detected')).body)
  assert.deepEqual(j.orchestrations.map(o => o.key).sort(), ['project', 'recent'])
})

test('the account the page gets is only its email, name and org: never its id, live, missed or offline', async (t) => {
  const ID = 'acct-uuid-must-not-reach-the-page'
  const acc = { account: { id: ID, email: 'me@x.com', name: 'Me', org: 'Org' } }
  // tick 1: both live; tick 2 (20 s on): odyssey missed, inside the grace; tick 3: odyssey offline
  const { route } = setup(t, [[O('flinki', acc), O('odyssey', acc)], [O('flinki', acc)], [O('flinki', acc)]])
  await route.tick()
  await route.tick()
  let j = JSON.parse((await call(route, '/api/detected')).body)
  assert.deepEqual(j.orchestrations.map(o => o.key), ['flinki', 'odyssey'])
  for (const o of j.orchestrations) assert.deepEqual(o.account, { email: 'me@x.com', name: 'Me', org: 'Org' }, o.key)
  await route.tick()
  const r = await call(route, '/api/detected')
  assert.ok(!r.body.includes(ID))
  j = JSON.parse(r.body)
  const od = j.orchestrations.find(o => o.key === 'odyssey')
  assert.equal(od.online, false)
  assert.deepEqual(od.account, { email: 'me@x.com', name: 'Me', org: null })
  assert.equal(JSON.parse((await call(route, '/api/detected')).body).orchestrations[0].account.id, undefined)
})

test('the account cache never keeps a result with no account (a file caught mid-write), so the next round reads again', async () => {
  let reads = 0
  const cache = makeAccountCache({
    stat: async () => ({ mtimeMs: 7 }),
    read: async () => (++reads === 1 ? { account: null, usage: null } : { account: { id: 'u1', email: 'me@x.com' }, usage: null }),
  })
  const dir = path.join(os.tmpdir(), 'no-such-claude-dir')
  assert.equal((await cache(dir)).account, null)
  assert.equal((await cache(dir)).account.id, 'u1', 'the same modified time is read again after a null')
  assert.equal((await cache(dir)).account.id, 'u1')
  assert.equal(reads, 2, 'a real account is kept')
})

test('a tick that starts while another is still scanning returns at once', async (t) => {
  const file = tempFile(t)
  let scans = 0
  const waiting = [] // every scan still waiting, released together, so a failing run never hangs the suite
  const releaseAll = () => waiting.splice(0).forEach(r => r([O('flinki')]))
  const route = makeDetectRoute({ scan: () => { scans++; return new Promise(r => waiting.push(r)) }, file, now: () => 1_000_000, port: 4317 })
  t.after(releaseAll)
  const first = route.tick()
  const second = route.tick()
  assert.equal(scans, 1, 'the second tick did not scan')
  releaseAll()
  await Promise.all([first, second])
  const third = route.tick()
  assert.equal(scans, 2, 'once the first is done, the next tick scans')
  releaseAll()
  await third
  // a scan that throws still lets the next tick run
  const failing = makeDetectRoute({ scan: async () => { scans++; throw new Error('disk') }, file, now: () => 1, port: 4317 })
  await failing.tick()
  await failing.tick()
  assert.equal(scans, 4)
})

test('detected.json is written when a step raised events, otherwise at most once a minute', async (t) => {
  const file = tempFile(t)
  let now = 1_000_000
  let list = [O('flinki')]
  const route = makeDetectRoute({ scan: async () => list, file, now: () => now, port: 4317 })
  const wrote = () => { const there = fs.existsSync(file); fs.rmSync(file, { force: true }); return there }
  await route.tick()
  assert.equal(wrote(), true, 'the first round is saved')
  now += 10_000
  await route.tick()
  assert.equal(wrote(), false, 'nothing happened 10 s later: no write')
  now += 10_000
  list = [O('flinki'), O('odyssey')]
  await route.tick()
  assert.equal(wrote(), true, 'a new orchestration is written at once')
  now += 10_000
  await route.tick()
  assert.equal(wrote(), false)
  now += 50_000
  await route.tick()
  assert.equal(wrote(), true, 'a minute after the last write, written again')
})
