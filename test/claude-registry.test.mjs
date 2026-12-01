// test/claude-registry.test.mjs
// claude-registry.mjs: the live Claude Code sessions and IDE windows, read from fixture folders. Secrets are planted
// in every fixture and must never come out, and the .key files must never be opened.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { readSessions, readIdeLocks } from '../claude-registry.mjs'

const SECRET = 'SECRET-TOKEN-must-not-leak'

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'))
  fs.mkdirSync(path.join(dir, 'sessions'))
  fs.mkdirSync(path.join(dir, 'ide'))
  const w = (f, v) => fs.writeFileSync(path.join(dir, f), typeof v === 'string' ? v : JSON.stringify(v))
  w('sessions/100.json', { pid: 100, sessionId: 's-a', cwd: 'C:\\work\\odyssey', name: 'Master', status: 'busy', entrypoint: 'claude-vscode', version: '2.1.332', startedAt: 1, messagingSocketPath: 'x' })
  w('sessions/200.json', { pid: 200, sessionId: 's-b', cwd: 'C:\\work\\odyssey', name: 'odyssey-69', status: 'idle', entrypoint: 'claude-vscode', version: '2.1.332', startedAt: 2 })
  w('sessions/300.json', { pid: 300, sessionId: 's-dead', cwd: 'C:\\work\\old', name: 'Gone', status: 'idle' })
  w('sessions/100.abc.key', SECRET)
  w('sessions/400.json', '{ half written')
  w('ide/1.lock', { pid: 900, workspaceFolders: ['c:\\work\\odyssey'], ideName: 'Antigravity', transport: 'ws', runningInWindows: true, authToken: SECRET })
  w('ide/2.lock', { pid: 901, workspaceFolders: ['c:\\work\\stale'], ideName: 'Antigravity', authToken: SECRET })
  return dir
}
const alive = pid => [100, 200, 900].includes(pid)

test('live sessions only, with the fields the dashboard uses and the folder they were found in', async () => {
  const dir = fixture()
  const s = await readSessions({ claudeDirs: [dir], alive })
  assert.deepEqual(s.map(x => x.sessionId).sort(), ['s-a', 's-b'])
  const a = s.find(x => x.sessionId === 's-a')
  assert.deepEqual(Object.keys(a).sort(), ['claudeDir', 'cwd', 'entrypoint', 'name', 'pid', 'sessionId', 'startedAt', 'status', 'version'])
  assert.equal(a.claudeDir, dir)
})

test('the .key files are never opened and a half-written session is skipped', async () => {
  const dir = fixture()
  const opened = []
  const spy = { ...fsp, readFile: (f, ...r) => (opened.push(String(f)), fsp.readFile(f, ...r)) }
  const s = await readSessions({ claudeDirs: [dir], alive: () => true, fsp: spy })
  assert.ok(opened.length > 0)
  assert.ok(opened.every(f => !f.endsWith('.key')), 'a .key file was opened')
  assert.ok(!JSON.stringify(s).includes(SECRET))
  assert.ok(!s.some(x => x.pid === 400))
})

test('IDE locks: live ones only, pid, IDE name and folders, the auth token dropped', async () => {
  const dir = fixture()
  const locks = await readIdeLocks({ claudeDirs: [dir], alive })
  assert.deepEqual(JSON.parse(JSON.stringify(locks)), [{ pid: 900, ideName: 'Antigravity', folders: ['c:\\work\\odyssey'] }])
  assert.ok(!JSON.stringify(locks).includes(SECRET))
})

test('a Claude folder with no sessions or ide folder gives empty lists', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-empty-'))
  assert.deepEqual(await readSessions({ claudeDirs: [dir], alive }), [])
  assert.deepEqual(await readIdeLocks({ claudeDirs: [dir], alive }), [])
})

test('a session or an IDE lock with pid 0 or below is skipped (process.kill(0) would test this very process group)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-pid-'))
  fs.mkdirSync(path.join(dir, 'sessions'))
  fs.mkdirSync(path.join(dir, 'ide'))
  fs.writeFileSync(path.join(dir, 'sessions', '0.json'), JSON.stringify({ pid: 0, cwd: 'c:/w/zero', name: 'Zero' }))
  fs.writeFileSync(path.join(dir, 'sessions', '1.json'), JSON.stringify({ pid: -5, cwd: 'c:/w/minus', name: 'Minus' }))
  fs.writeFileSync(path.join(dir, 'ide', '0.lock'), JSON.stringify({ pid: 0, ideName: 'Cursor', workspaceFolders: ['c:/w/zero'] }))
  assert.deepEqual(await readSessions({ claudeDirs: [dir], alive: () => true }), [])
  assert.deepEqual(await readIdeLocks({ claudeDirs: [dir], alive: () => true }), [])
})
