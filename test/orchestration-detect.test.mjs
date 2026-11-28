// test/orchestration-detect.test.mjs
// orchestration-detect.mjs: live sessions grouped into orchestrations, one per project folder, matched to the
// dashboard's projects, with the IDE and the Claude account that runs them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { group, folderKey } from '../orchestration-detect.mjs'

const plain = v => JSON.parse(JSON.stringify(v))
const S = (pid, cwd, name, status = 'idle', claudeDir = 'C:/u/.claude') => ({ pid, sessionId: `s${pid}`, cwd, name, status, entrypoint: 'claude-vscode', version: '1', startedAt: pid, claudeDir })
const ACC = new Map([['C:/u/.claude', { account: { id: 'u1', email: 'me@x.com', name: 'Me', org: 'Org' }, usage: { session: { pct: 48, resetsAt: null }, week: { pct: 22, resetsAt: null }, fetchedAt: null } }]])
const PROJECTS = [{ id: 'flinki-v2', name: 'Flinki', repo: 'C:/Users/me/flinki-v2', sessionCwdMatch: 'flinki-v2' }]

test('folderKey: case, slashes and a trailing slash do not split one folder in two', () => {
  assert.equal(folderKey('C:\\Work\\Odyssey\\'), 'c:/work/odyssey')
  assert.equal(folderKey('c:/work/odyssey'), 'c:/work/odyssey')
})

test('sessions in one folder are one orchestration; a known project keeps its name and id', () => {
  const sessions = [S(1, 'c:\\Users\\me\\flinki-v2', 'Master', 'busy'), S(2, 'C:\\Users\\me\\flinki-v2', 'Agent 3'), S(3, 'c:\\work\\odyssey', 'Master')]
  const out = plain(group({ sessions, locks: [], projects: PROJECTS, currentId: 'flinki-v2', accounts: ACC }))
  assert.equal(out.length, 2)
  assert.equal(out[0].name, 'Flinki')
  assert.equal(out[0].projectId, 'flinki-v2')
  assert.equal(out[0].current, true)
  assert.equal(out[0].busy, 1)
  assert.deepEqual(out[0].agents, [{ name: 'Agent 3', status: 'idle' }, { name: 'Master', status: 'busy' }])
  assert.equal(out[1].name, 'Odyssey')
  assert.equal(out[1].projectId, null)
  assert.equal(out[1].current, false)
})

test('a session in a worktree or subfolder joins the IDE workspace folder that holds it', () => {
  const sessions = [S(1, 'c:\\work\\odyssey\\.worktrees\\fix-a', 'Agent 1'), S(2, 'c:\\work\\odyssey', 'Master')]
  const locks = [{ pid: 9, ideName: 'Antigravity', folders: ['c:\\work\\odyssey'] }]
  const out = plain(group({ sessions, locks, projects: [], currentId: 'flinki-v2', accounts: ACC }))
  assert.equal(out.length, 1)
  assert.equal(out[0].ide, 'Antigravity')
  assert.equal(out[0].agents.length, 2)
})

test('the account and usage come from the Claude folder the sessions run under', () => {
  const out = plain(group({ sessions: [S(1, 'c:/work/odyssey', 'Master')], locks: [], projects: [], currentId: 'x', accounts: ACC }))
  assert.equal(out[0].account.email, 'me@x.com')
  assert.equal(out[0].usage.session.pct, 48)
})

test('a folder with sessions from two Claude folders shows the busier account', () => {
  const two = new Map([...ACC, ['C:/u/other', { account: { id: 'u2', email: 'two@x.com', name: 'Two', org: null }, usage: null }]])
  const sessions = [S(1, 'c:/w/a', 'A', 'idle', 'C:/u/.claude'), S(2, 'c:/w/a', 'B', 'busy', 'C:/u/other'), S(3, 'c:/w/a', 'C', 'busy', 'C:/u/other')]
  const out = plain(group({ sessions, locks: [], projects: [], currentId: 'x', accounts: two }))
  assert.equal(out[0].account.email, 'two@x.com')
})

test('no sessions, no orchestrations', () => {
  assert.deepEqual(plain(group({ sessions: [], locks: [], projects: PROJECTS, currentId: 'flinki-v2', accounts: ACC })), [])
})
