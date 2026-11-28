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
