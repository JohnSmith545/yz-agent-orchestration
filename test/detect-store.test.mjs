// test/detect-store.test.mjs
// detect-store.mjs: the remembered orchestrations, and the events the page turns into toasts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { step, readState, writeState } from '../detect-store.mjs'

const O = (key, name = key, extra = {}) => ({ key, name, folder: `c:/w/${key}`, projectId: null, ide: 'Antigravity', current: false, agents: [], busy: 0, account: { email: 'me@x.com' }, usage: null, ...extra })
const kinds = r => r.events.map(e => `${e.kind}:${e.key}`)
const T0 = 1_000_000

test('the very first scan remembers what is running without calling any of it new', () => {
  const r = step(null, [O('flinki'), O('odyssey')], T0)
  assert.deepEqual(kinds(r), [])
  assert.equal(r.state.seen.odyssey.online, true)
})

test('a folder never seen before is new', () => {
  const a = step(null, [O('flinki')], T0)
  const b = step(a.state, [O('flinki'), O('odyssey', 'Odyssey')], T0 + 10_000)
  assert.deepEqual(kinds(b), ['new:odyssey'])
  assert.equal(b.events[0].name, 'Odyssey')
  assert.equal(b.events[0].seq, 1)
})

test('it goes offline only after the grace period, then comes back online', () => {
  let s = step(null, [O('flinki'), O('odyssey')], T0).state
  let r = step(s, [O('flinki')], T0 + 10_000)
  assert.deepEqual(kinds(r), [], 'one missed scan is not offline yet')
  r = step(r.state, [O('flinki')], T0 + 45_000)
  assert.deepEqual(kinds(r), ['offline:odyssey'])
  assert.equal(r.state.seen.odyssey.online, false)
  r = step(r.state, [O('flinki'), O('odyssey')], T0 + 90_000)
  assert.deepEqual(kinds(r), ['online:odyssey'])
})

test('sequence numbers keep rising and the log keeps the newest 50', () => {
  let s = step(null, [], T0).state
  for (let i = 0; i < 60; i++) s = step(s, [O(`p${i}`)], T0 + i * 100_000).state
  assert.equal(s.log.length, 50)
  assert.ok(s.log.every((e, i, all) => i === 0 || e.seq > all[i - 1].seq))
  assert.equal(s.seq, s.log.at(-1).seq)
})

test('the file round-trips and a broken file starts fresh', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'det-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'detected.json')
  const { state } = step(null, [O('flinki')], T0)
  writeState(file, state)
  assert.deepEqual(readState(file), state)
  fs.writeFileSync(file, '{ nope')
  assert.equal(readState(file), null)
})

test('a missing file or one of another version starts fresh, and a write makes its folder', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'det-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'not-yet', 'detected.json')
  assert.equal(readState(file), null)
  writeState(file, { v: 2, seq: 0, seen: {}, log: [] })
  assert.equal(readState(file), null)
})

test('a scan with no account keeps the last one, and the state it was given is left alone', () => {
  const a = step(null, [O('flinki', 'Flinki', { account: { email: 'me@x.com', name: 'Me', id: 'u1', org: 'Org' } })], T0)
  const before = JSON.stringify(a.state)
  const b = step(a.state, [O('flinki', 'Flinki', { account: null })], T0 + 10_000)
  assert.deepEqual(b.state.seen.flinki.account, { email: 'me@x.com', name: 'Me' })
  assert.equal(JSON.stringify(a.state), before)
})

test('the saved state never holds usage, only who the account is', () => {
  const { state } = step(null, [O('flinki', 'Flinki', { usage: { session: { pct: 1 } } })], T0)
  assert.ok(!('usage' in state.seen.flinki))
})

const DAY = 86_400_000

test('an offline folder that is not a project is forgotten 30 days after it was last seen; a project is kept forever', () => {
  let s = step(null, [O('odyssey'), O('scratch'), O('flinki', 'Flinki', { projectId: 'flinki-v2' })], T0).state
  s = step(s, [], T0 + 60_000).state // all three go offline
  assert.deepEqual(Object.values(s.seen).map(x => x.online), [false, false, false])
  let r = step(s, [O('scratch')], T0 + 29 * DAY)
  assert.ok('odyssey' in r.state.seen, '29 days: still remembered')
  r = step(r.state, [O('scratch')], T0 + 31 * DAY)
  assert.ok(!('odyssey' in r.state.seen), '31 days offline and not a project: forgotten')
  assert.ok('scratch' in r.state.seen, 'a folder seen again is kept')
  assert.ok('flinki' in r.state.seen, 'a project entry is never forgotten')
  r = step(r.state, [O('scratch'), O('flinki', 'Flinki', { projectId: 'flinki-v2' })], T0 + 90 * DAY)
  assert.deepEqual(kinds(r), ['online:flinki'], 'so its online toast still fires when it comes back')
})

test('readState: a seen that is not a plain object is no state at all', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'det-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'detected.json')
  for (const seen of [null, [], 'x', 3]) {
    fs.writeFileSync(file, JSON.stringify({ v: 1, seq: 1, seen, log: [] }))
    assert.equal(readState(file), null, JSON.stringify(seen))
  }
})

test('readState: hand-broken entries are dropped and a seq that is not a number is 0', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'det-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'detected.json')
  const good = { name: 'Odyssey', folder: 'c:/w/odyssey', projectId: null, ide: null, firstSeen: 'x', lastSeen: T0, online: false, account: null }
  fs.writeFileSync(file, JSON.stringify({
    v: 1, seq: 'seven', log: [],
    seen: { good, text: 'nope', none: null, list: [1], when: { ...good, lastSeen: 'yesterday' }, gone: { ...good, lastSeen: undefined } },
  }))
  const s = readState(file)
  assert.equal(s.seq, 0)
  assert.deepEqual(Object.keys(s.seen), ['good'])
  assert.deepEqual(s.seen.good, good)
  // and a step over it does not crash
  assert.doesNotThrow(() => step(s, [O('odyssey')], T0 + 1000))
})
