// test/claude-account.test.mjs
// claude-account.mjs: who is signed in to a Claude folder, and that account's session and weekly usage as Claude
// Code last cached it. Only the allowed fields come out; usage of a different account never does.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { accountFor } from '../claude-account.mjs'

const SECRET = 'SECRET-must-not-leak'
const FILE = {
  oauthAccount: { accountUuid: 'u-1', emailAddress: 'me@example.com', displayName: 'Me', organizationName: 'My Org', billingType: 'stripe_subscription' },
  cachedUsageUtilization: {
    fetchedAtMs: 1795830000000, accountUuid: 'u-1',
    utilization: { five_hour: { utilization: 48, resets_at: '2026-11-28T12:00:00Z' }, seven_day: { utilization: 22, resets_at: '2026-12-01T00:00:00Z' } },
  },
  primaryApiKey: SECRET,
  projects: { 'c:/x': { history: [SECRET] } },
}

// every fixture home holds a planted fake secret: removed when the file is done, so they do not pile up in the temp folder
const made = []
after(() => { for (const h of made) fs.rmSync(h, { recursive: true, force: true }) })

function home(file = FILE, where = 'home') {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'acct-'))
  made.push(h)
  fs.mkdirSync(path.join(h, '.claude'))
  const other = path.join(h, 'other-claude')
  fs.mkdirSync(other)
  if (file) fs.writeFileSync(where === 'home' ? path.join(h, '.claude.json') : path.join(other, '.claude.json'), typeof file === 'string' ? file : JSON.stringify(file))
  return { h, other }
}

test('the default folder reads ~/.claude.json: account and both limits', async () => {
  const { h } = home()
  const r = await accountFor(path.join(h, '.claude'), { home: h })
  assert.deepEqual(r.account, { id: 'u-1', email: 'me@example.com', name: 'Me', org: 'My Org' })
  assert.deepEqual(r.usage.session, { pct: 48, resetsAt: '2026-11-28T12:00:00.000Z' })
  assert.deepEqual(r.usage.week, { pct: 22, resetsAt: '2026-12-01T00:00:00.000Z' })
  assert.equal(r.usage.fetchedAt, new Date(1795830000000).toISOString())
})

test('another folder (CLAUDE_CONFIG_DIR) reads its own .claude.json', async () => {
  const { h, other } = home(FILE, 'other')
  const r = await accountFor(other, { home: h })
  assert.equal(r.account.email, 'me@example.com')
})

test('nothing else in the file comes out', async () => {
  const { h } = home()
  const r = await accountFor(path.join(h, '.claude'), { home: h })
  assert.ok(!JSON.stringify(r).includes(SECRET))
})

test('usage cached for a different account is not shown', async () => {
  const { h } = home({ ...FILE, cachedUsageUtilization: { ...FILE.cachedUsageUtilization, accountUuid: 'u-OLD' } })
  const r = await accountFor(path.join(h, '.claude'), { home: h })
  assert.equal(r.account.id, 'u-1')
  assert.equal(r.usage, null)
})

test('reset times in epoch seconds become ISO strings; a missing file gives nulls', async () => {
  const secs = { ...FILE, cachedUsageUtilization: { ...FILE.cachedUsageUtilization, utilization: { five_hour: { utilization: 10, resets_at: 1795840000 } } } }
  const { h } = home(secs)
  const r = await accountFor(path.join(h, '.claude'), { home: h })
  assert.equal(r.usage.session.resetsAt, new Date(1795840000 * 1000).toISOString())
  assert.equal(r.usage.week, null)
  const empty = home(null)
  assert.deepEqual(await accountFor(path.join(empty.h, '.claude'), { home: empty.h }), { account: null, usage: null })
})

test('a half-written file gives nulls and logs nothing (a parse error message quotes the file text)', async (t) => {
  const { h } = home(`{ "primaryApiKey": "${SECRET}", "oauthAccount": { "accountUuid": "u-`)
  const logged = []
  for (const k of ['log', 'warn', 'error', 'info', 'debug']) t.mock.method(console, k, (...a) => logged.push(a))
  const r = await accountFor(path.join(h, '.claude'), { home: h })
  assert.deepEqual(r, { account: null, usage: null })
  assert.deepEqual(logged, [])
})

test('a limit with no figure is left out, never shown as 0 percent', async () => {
  const blank = { ...FILE, cachedUsageUtilization: { ...FILE.cachedUsageUtilization, utilization: { five_hour: { utilization: null, resets_at: null }, seven_day: { utilization: '', resets_at: null } } } }
  const { h } = home(blank)
  const r = await accountFor(path.join(h, '.claude'), { home: h })
  assert.equal(r.usage.session, null)
  assert.equal(r.usage.week, null)
})

test('a reset time out of the date range gives a null time, not a crash', async () => {
  const far = { ...FILE, cachedUsageUtilization: { ...FILE.cachedUsageUtilization, fetchedAtMs: 1e20, utilization: { five_hour: { utilization: 5, resets_at: 1e20 } } } }
  const { h } = home(far)
  const r = await accountFor(path.join(h, '.claude'), { home: h })
  assert.deepEqual(r.usage.session, { pct: 5, resetsAt: null })
  assert.equal(r.usage.fetchedAt, null)
})
