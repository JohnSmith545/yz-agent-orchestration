# Orchestration Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The dashboard notices Claude Code orchestrations running in other IDE windows (for example Odyssey in Antigravity), says "New agent orchestration detected", lets the user add one as a project with a clone of an existing orchestration, shows every orchestration side by side with the Claude account running it and its session and weekly usage on hover, and says when one goes offline or comes back online.

**Architecture:** Claude Code already writes everything needed to disk. `<claudeDir>/sessions/<pid>.json` lists each running session with its folder, name and busy or idle status. `<claudeDir>/ide/<n>.lock` names the IDE and its workspace folders. The account file (`~/.claude.json` for the default folder, `<dir>/.claude.json` for any other) holds `oauthAccount` and `cachedUsageUtilization`, which Claude Code refreshes itself. A server module reads these on a 10 second timer, groups live sessions into orchestrations by folder, compares with a saved list to raise new, online and offline events, and serves `GET /api/detected`. The page polls it, raises toasts, draws orchestration cards on the Agents page, and shows a usage card on hover over a project name.

**Tech Stack:** Node 20, zero dependencies, `node:fs/promises`, `node:test`, `node:vm`, plain browser JS.

**Spec:** the user's request of 2026-11-28, verbatim: "build the yz-orchestration to detect open IDE's on other projects that is running claude agents, it will notify the user 'New agent orchestration detected' and will add that as project 2 that the user can simultaneously see the orchestration and what claude account is running that orchestration. upon hovering on that project name it should also show their usage session and weekly. once the IDE is close it will just go offline and the next time it is opened, it just says that that agent orchestration is online. Like let's say i opened antigravity/VScode project Odyssey... yz should be able to pick it up... i'm currently using Flinki agent orchestration to build on yz as well so this is my default orchestration already, so the orchestration name should be associated with the project and can be cloned to another project."

**Scope decision (say it in the pull request):** "simultaneously see" is met by live orchestration cards for every detected orchestration on one page (agents, busy or idle, account, usage, online or offline). The full diagram, tickets and flows stay one project at a time, because the server reads one project's config and data per process; seeing another project's full diagram is the existing Switch. A side-by-side full diagram would mean a second server process per project and is a separate piece of work.

## Global Constraints

- **Secrets, never:** never open `<claudeDir>/sessions/*.key` (filter with `/^\d+\.json$/`, as `server.mjs` `liveSessions` already does). In an IDE lock, keep only `pid`, `ideName` and `workspaceFolders`; `authToken` is dropped at parse time and must never appear in memory past the parse, in a log, in a file or in a response. In the account file keep only `oauthAccount.accountUuid`, `emailAddress`, `displayName`, `organizationName` and `cachedUsageUtilization`. Tests prove each of these with a fixture holding a fake secret.
- **Builders and QA never read the real files** in `~/.claude/ide`, `~/.claude/sessions/*.key` or the real `~/.claude.json`. Tests use fixture folders under `os.tmpdir()`.
- `GET /api/detected` answers only when the `Host` header is `127.0.0.1:<port>` or `localhost:<port>` (`hostAllowed` from `local-origin.mjs`), so a rebinding page cannot read the email. It is never served by `phone-server.mjs`.
- Usage counts only when `cachedUsageUtilization.accountUuid === oauthAccount.accountUuid` (an account changed by `/login` must not show the old account's usage).
- Flinki stays the default (primary) project. Detection never switches project or adds one by itself; only the user's click does.
- A missing, unreadable or half-written file is skipped for that round, never a crash.
- Zero dependencies. Browser files are IIFEs on `window.<Name>`; each goes into `public/index.html` and `checkList`. Server files go into `checkList` too (`node --check <file>.mjs`).
- Copy: plain English, no em dashes, every value through an escape function.
- Commits: the repo's git user is the sole author. NO `Co-Authored-By` line, no AI attribution. No double quotes or apostrophes in commit message bodies.
- Before each commit: `npm run check` and `npm test` both pass.

## File Structure

| File | New or changed | One job |
| --- | --- | --- |
| `claude-registry.mjs` | new | Reads live sessions and IDE locks from every Claude folder, safely |
| `claude-account.mjs` | new | Reads one Claude folder's account and usage, only the allowed fields |
| `orchestration-detect.mjs` | new | Pure: groups live sessions into orchestrations by folder |
| `detect-store.mjs` | new | Pure step plus file I/O: the saved list and its new, online and offline events |
| `detect-routes.mjs` | new | The 10 second scan timer and `GET /api/detected` |
| `server.mjs` | changed | Constructs and starts the route (3 lines) |
| `public/notify.js` | changed | One `run` action kind so a toast button can call a function |
| `public/detect-watch.js` | new | Polls, raises the toasts, dispatches a `detected` event |
| `public/detect-add.js` | new | The Add as project dialog, cloning an orchestration |
| `public/orch-cards.js` | new | The orchestration cards on the Agents page |
| `public/project-usage.js` | new | The hover card with account, session and weekly usage |
| `public/project-menu.js` | changed | Exposes `switchTo`; marks project names for the hover card |
| `public/detect.css` | new | Cards, dialog and hover card |
| `test/claude-registry.test.mjs`, `test/claude-account.test.mjs`, `test/orchestration-detect.test.mjs`, `test/detect-store.test.mjs`, `test/detect-routes.test.mjs`, `test/detect-ui.test.mjs` | new | One test file per unit |

If Plan `2026-11-28-ui-enhancement-and-evaluation.md` has merged, the Agents page `mount()` has `#plBrief` where the three strips were; Task 8 adds `#plOrchs` above whichever is there.

---

### Task 1: Read live sessions and IDE locks safely

**Files:**
- Create: `claude-registry.mjs`
- Modify: `package.json` (`checkList`)
- Test: `test/claude-registry.test.mjs`

**Interfaces:**
- Produces:
  - `readSessions({ claudeDirs, alive, fsp }) -> Promise<Session[]>` where `Session = { pid, sessionId, cwd, name, status, entrypoint, version, startedAt, claudeDir }`.
  - `readIdeLocks({ claudeDirs, alive, fsp }) -> Promise<Lock[]>` where `Lock = { pid, ideName, folders: string[] }`.
  - `processAlive(pid) -> boolean` (the same rule as `server.mjs:389`).
  - `fsp` defaults to `node:fs/promises`; `alive` defaults to `processAlive`.

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/claude-registry.test.mjs`
Expected: FAIL with `Cannot find module '../claude-registry.mjs'`.

- [ ] **Step 3: Write `claude-registry.mjs`**

```js
// What Claude Code says is running right now, read from its own folders (the user, 2026-11-28: detect other IDE
// projects running Claude agents). Two sources, in every Claude folder the dashboard knows (CLAUDE_DIRS):
//
//   <dir>/sessions/<pid>.json   one per running Claude Code session: its folder, name, busy or idle
//   <dir>/ide/<n>.lock          one per IDE window with the Claude extension: its IDE name and workspace folders
//
// ⚠️ SECRETS. The sessions folder also holds <pid>.<hash>.key files: never opened (only /^\d+\.json$/ is read). An
// IDE lock carries an authToken: the parse keeps pid, ideName and workspaceFolders and drops the rest on the spot,
// so the token is never kept, logged, saved or sent. Both are tested with planted fake secrets.
//
// A file is a claim, not proof: both folders keep files of processes that died without cleaning up, so every entry
// is checked with alive(pid) and dropped when the process is gone.
//
//   readSessions({ claudeDirs, alive?, fsp? }) -> [{ pid, sessionId, cwd, name, status, entrypoint, version, startedAt, claudeDir }]
//   readIdeLocks({ claudeDirs, alive?, fsp? }) -> [{ pid, ideName, folders }]
//   processAlive(pid)
import fsPromises from 'node:fs/promises'
import path from 'node:path'

export function processAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

async function list(fsp, dir, pattern) {
  try {
    return (await fsp.readdir(dir)).filter(f => pattern.test(f))
  } catch {
    return []
  }
}

async function readJson(fsp, file) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'))
  } catch {
    return null // missing, or caught mid-write: skipped this round
  }
}

export async function readSessions({ claudeDirs, alive = processAlive, fsp = fsPromises }) {
  const out = []
  for (const claudeDir of claudeDirs) {
    const dir = path.join(claudeDir, 'sessions')
    for (const f of await list(fsp, dir, /^\d+\.json$/)) {
      const s = await readJson(fsp, path.join(dir, f))
      if (!s || !Number.isInteger(s.pid) || typeof s.cwd !== 'string' || !alive(s.pid)) continue
      out.push({
        pid: s.pid, sessionId: String(s.sessionId ?? ''), cwd: s.cwd, name: String(s.name ?? ''),
        status: s.status === 'busy' ? 'busy' : 'idle', entrypoint: String(s.entrypoint ?? ''),
        version: String(s.version ?? ''), startedAt: Number(s.startedAt) || 0, claudeDir,
      })
    }
  }
  return out
}

export async function readIdeLocks({ claudeDirs, alive = processAlive, fsp = fsPromises }) {
  const out = []
  for (const claudeDir of claudeDirs) {
    const dir = path.join(claudeDir, 'ide')
    for (const f of await list(fsp, dir, /^\d+\.lock$/)) {
      const raw = await readJson(fsp, path.join(dir, f))
      // keep three fields, drop the rest (authToken among them) before anything else sees it
      const lock = raw && { pid: raw.pid, ideName: raw.ideName, folders: raw.workspaceFolders }
      if (!lock || !Number.isInteger(lock.pid) || !Array.isArray(lock.folders) || !alive(lock.pid)) continue
      out.push({ pid: lock.pid, ideName: String(lock.ideName ?? 'IDE'), folders: lock.folders.filter(x => typeof x === 'string') })
    }
  }
  return out
}
```

Add `&& node --check claude-registry.mjs` to `checkList`.

- [ ] **Step 4: Run the tests**

Run: `node --test test/claude-registry.test.mjs && npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add claude-registry.mjs package.json test/claude-registry.test.mjs
git commit -m "Read live Claude sessions and IDE windows without touching their secrets"
```

---

### Task 2: Read the account and usage of a Claude folder

**Files:**
- Create: `claude-account.mjs`
- Modify: `package.json`
- Test: `test/claude-account.test.mjs`

**Interfaces:**
- Produces: `accountFor(claudeDir, { home, fsp }) -> Promise<{ account: { id, email, name, org } | null, usage: { session: Limit | null, week: Limit | null, fetchedAt: string | null } | null }>` where `Limit = { pct: number, resetsAt: string | null }`. The account file is `path.join(home, '.claude.json')` when `claudeDir` is `path.join(home, '.claude')`, else `path.join(claudeDir, '.claude.json')`.

- [ ] **Step 1: Write the failing test**

```js
// test/claude-account.test.mjs
// claude-account.mjs: who is signed in to a Claude folder, and that account's session and weekly usage as Claude
// Code last cached it. Only the allowed fields come out; usage of a different account never does.
import { test } from 'node:test'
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

function home(file = FILE, where = 'home') {
  const h = fs.mkdtempSync(path.join(os.tmpdir(), 'acct-'))
  fs.mkdirSync(path.join(h, '.claude'))
  const other = path.join(h, 'other-claude')
  fs.mkdirSync(other)
  if (file) fs.writeFileSync(where === 'home' ? path.join(h, '.claude.json') : path.join(other, '.claude.json'), JSON.stringify(file))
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/claude-account.test.mjs`
Expected: FAIL with `Cannot find module '../claude-account.mjs'`.

- [ ] **Step 3: Write `claude-account.mjs`**

```js
// Which Claude account runs an orchestration, and how much of its session (5 hour) and weekly limit it has used
// (the user, 2026-11-28: "what claude account is running that orchestration ... upon hovering on that project name
// it should also show their usage session and weekly"). Claude Code keeps both in its account file and refreshes
// the usage itself, so the dashboard only reads:
//
//   ~/.claude.json            for the default folder (~/.claude)
//   <dir>/.claude.json        for any other folder (CLAUDE_CONFIG_DIR, config.claudeDirs)
//
// ⚠️ The file holds much more than this (project history, settings, sometimes keys). ONLY these fields are copied
// out: oauthAccount.accountUuid, emailAddress, displayName, organizationName, and cachedUsageUtilization. The usage
// is shown only when it was cached for the account signed in NOW (accountUuid equal): after /login to another
// account the old figures would be someone else's.
//
//   accountFor(claudeDir, { home?, fsp? }) -> { account: { id, email, name, org } | null,
//                                               usage: { session, week, fetchedAt } | null }
import fsPromises from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const str = v => (typeof v === 'string' && v ? v : null)
const iso = v => {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v).toISOString()
  if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return new Date(v).toISOString()
  return null
}
const limit = u => (u && Number.isFinite(Number(u.utilization)) ? { pct: Math.round(Number(u.utilization)), resetsAt: iso(u.resets_at) } : null)

export function accountFile(claudeDir, home = os.homedir()) {
  const dflt = path.resolve(home, '.claude')
  return path.resolve(claudeDir) === dflt ? path.join(home, '.claude.json') : path.join(claudeDir, '.claude.json')
}

export async function accountFor(claudeDir, { home = os.homedir(), fsp = fsPromises } = {}) {
  let raw
  try {
    raw = JSON.parse(await fsp.readFile(accountFile(claudeDir, home), 'utf8'))
  } catch {
    return { account: null, usage: null }
  }
  const o = raw?.oauthAccount
  const account = o && str(o.accountUuid)
    ? { id: o.accountUuid, email: str(o.emailAddress), name: str(o.displayName), org: str(o.organizationName) }
    : null
  const c = raw?.cachedUsageUtilization
  const usage = account && c && c.accountUuid === account.id
    ? { session: limit(c.utilization?.five_hour), week: limit(c.utilization?.seven_day), fetchedAt: iso(c.fetchedAtMs) }
    : null
  raw = null // nothing else from the file is kept
  return { account, usage }
}
```

Add `&& node --check claude-account.mjs` to `checkList`.

- [ ] **Step 4: Run the tests**

Run: `node --test test/claude-account.test.mjs && npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add claude-account.mjs package.json test/claude-account.test.mjs
git commit -m "Read which Claude account runs a folder and its session and weekly usage"
```

---

### Task 3: Group live sessions into orchestrations

**Files:**
- Create: `orchestration-detect.mjs`
- Modify: `package.json`
- Test: `test/orchestration-detect.test.mjs`

**Interfaces:**
- Consumes: `Session[]` and `Lock[]` from Task 1; `{ account, usage }` from Task 2.
- Produces: `folderKey(p) -> string` (lower case, forward slashes, no trailing slash) and `group({ sessions, locks, projects, currentId, accounts }) -> Orchestration[]` where:
  - `projects = [{ id, name, repo, sessionCwdMatch }]`
  - `accounts = Map<claudeDir, { account, usage }>`
  - `Orchestration = { key, name, folder, projectId, current, ide, agents: [{ name, status }], busy, account, usage }`, sorted current first, then by name.

- [ ] **Step 1: Write the failing test**

```js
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/orchestration-detect.test.mjs`
Expected: FAIL with `Cannot find module '../orchestration-detect.mjs'`.

- [ ] **Step 3: Write `orchestration-detect.mjs`**

```js
// Live Claude Code sessions, grouped into orchestrations (the user, 2026-11-28: "detect open IDEs on other projects
// that are running claude agents"). One orchestration is one project folder with at least one live session.
//
// THE FOLDER of a session is, in order: the longest IDE workspace folder that holds its cwd (so a worktree under
// .worktrees joins its project), else the longest known project repo that holds it, else its own cwd.
// THE NAME is the dashboard project's name when the folder is a known project (projects.json), else the folder's
// last part, capitalised (prettyName in project-store.mjs).
// THE ACCOUNT is the one of the Claude folder most of its busy sessions run under (ties: most sessions).
//
//   PURE: folderKey(p), group({ sessions, locks, projects, currentId, accounts }) -> Orchestration[]
import { prettyName } from './project-store.mjs'

export const folderKey = p => String(p ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
const holds = (folder, cwd) => cwd === folder || cwd.startsWith(`${folder}/`)
const longest = (cwd, folders) => folders.filter(f => f && holds(f, cwd)).sort((a, b) => b.length - a.length)[0] || null

export function group({ sessions, locks, projects, currentId, accounts }) {
  const lockFolders = new Map() // folder key -> IDE name
  const lockRaw = new Map() // folder key -> the folder as the IDE spells it (Add as project uses it as the repo)
  for (const l of locks) for (const f of l.folders) {
    lockFolders.set(folderKey(f), l.ideName)
    lockRaw.set(folderKey(f), f)
  }
  const repoOf = new Map(projects.filter(p => p.repo).map(p => [folderKey(p.repo), p]))
  const byFolder = new Map()
  for (const s of sessions) {
    const cwd = folderKey(s.cwd)
    const key = longest(cwd, [...lockFolders.keys()]) || longest(cwd, [...repoOf.keys()]) || cwd
    if (!byFolder.has(key)) byFolder.set(key, [])
    byFolder.get(key).push(s)
  }
  const out = []
  for (const [key, list] of byFolder) {
    const project = repoOf.get(key) || projects.find(p => p.sessionCwdMatch && key.endsWith(`/${folderKey(p.sessionCwdMatch)}`)) || null
    const tally = new Map()
    for (const s of list) {
      const t = tally.get(s.claudeDir) || { busy: 0, all: 0 }
      t.busy += s.status === 'busy' ? 1 : 0
      t.all += 1
      tally.set(s.claudeDir, t)
    }
    const dir = [...tally.entries()].sort((a, b) => b[1].busy - a[1].busy || b[1].all - a[1].all)[0][0]
    const acc = accounts.get(dir) || { account: null, usage: null }
    // the folder as written on disk: the IDE spelling, else the project repo, else the shortest session cwd
    const folder = lockRaw.get(key) || project?.repo || list.map(s => s.cwd).sort((a, b) => a.length - b.length)[0]
    out.push({
      key,
      name: project?.name || prettyName(key),
      folder,
      projectId: project?.id || null,
      current: !!project && project.id === currentId,
      ide: lockFolders.get(key) || null,
      agents: list.map(s => ({ name: s.name || `pid ${s.pid}`, status: s.status })).sort((a, b) => a.name.localeCompare(b.name)),
      busy: list.filter(s => s.status === 'busy').length,
      account: acc.account,
      usage: acc.usage,
    })
  }
  return out.sort((a, b) => b.current - a.current || a.name.localeCompare(b.name))
}
```

`prettyName` (`project-store.mjs:160`) takes a full path and returns its last part with dashes as spaces and the first letter capitalised (`c:/work/odyssey` gives `Odyssey`, `C:/x/flinki-v2` gives `Flinki v2`), the same name Add a project suggests. Importing `project-store.mjs` reads `projects.json` at import time; that is fine in tests (a missing file is read safely). Add `&& node --check orchestration-detect.mjs` to `checkList`.

- [ ] **Step 4: Run the tests**

Run: `node --test test/orchestration-detect.test.mjs && npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add orchestration-detect.mjs package.json test/orchestration-detect.test.mjs
git commit -m "Group live Claude sessions into orchestrations by project folder"
```

---

### Task 4: Remember orchestrations and raise new, online and offline events

**Files:**
- Create: `detect-store.mjs`
- Modify: `package.json`
- Test: `test/detect-store.test.mjs`

**Interfaces:**
- Consumes: `Orchestration[]` from Task 3.
- Produces:
  - `step(prev, live, now, { graceMs = 30000, keep = 50 }) -> { state, events }`.
  - `state = { v: 1, seq, seen: { [key]: { name, folder, projectId, ide, firstSeen, lastSeen, online, account } }, log: Event[] }`.
  - `Event = { seq, at, kind: 'new' | 'online' | 'offline', key, name }`.
  - `readState(file)`, `writeState(file, state)`, `DETECT_FILE` (`path.join(DATA_ROOT, 'detected.json')`).

- [ ] **Step 1: Write the failing test**

```js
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

test('the file round-trips and a broken file starts fresh', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'det-'))
  const file = path.join(dir, 'detected.json')
  const { state } = step(null, [O('flinki')], T0)
  writeState(file, state)
  assert.deepEqual(readState(file), state)
  fs.writeFileSync(file, '{ nope')
  assert.equal(readState(file), null)
})

test('the saved state never holds usage, only who the account is', () => {
  const { state } = step(null, [O('flinki', 'Flinki', { usage: { session: { pct: 1 } } })], T0)
  assert.ok(!('usage' in state.seen.flinki))
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/detect-store.test.mjs`
Expected: FAIL with `Cannot find module '../detect-store.mjs'`.

- [ ] **Step 3: Write `detect-store.mjs`**

```js
// The orchestrations the dashboard has seen, and what changed (the user, 2026-11-28: notify "New agent orchestration
// detected"; "once the IDE is closed it will just go offline and the next time it is opened, it just says that that
// agent orchestration is online"). Saved in data/detected.json, shared by every project (DATA_ROOT, not a project's
// own folder), so switching project does not forget them.
//
// RULES
//   - The first scan ever only remembers: everything already running is not "new" (no toast storm on first start).
//   - new      a folder never seen before
//   - offline  a folder not seen for graceMs (30 s): one missed scan while a session file is rewritten is not offline
//   - online   a folder seen again after it went offline
//   - The log keeps the newest `keep` (50) events, each with a rising seq the page asks after (?since=seq).
//   - Usage is never saved (it is fresh on every scan); the account's email and name are, to show who ran it last.
//
//   PURE: step(prev, live, now, { graceMs, keep }) -> { state, events }
//   FILE: DETECT_FILE, readState(file), writeState(file, state)
import fs from 'node:fs'
import path from 'node:path'
import { DATA_ROOT } from './project-store.mjs'
import { writeAtomic } from './atomic-write.mjs'

export const DETECT_FILE = path.join(DATA_ROOT, 'detected.json')

export function step(prev, live, now, { graceMs = 30_000, keep = 50 } = {}) {
  const first = !prev
  const state = { v: 1, seq: prev?.seq || 0, seen: { ...(prev?.seen || {}) }, log: [...(prev?.log || [])] }
  const events = []
  const add = (kind, key, name) => {
    state.seq += 1
    const e = { seq: state.seq, at: new Date(now).toISOString(), kind, key, name }
    events.push(e)
    state.log.push(e)
  }
  const liveKeys = new Set()
  for (const o of live) {
    liveKeys.add(o.key)
    const was = state.seen[o.key]
    if (!was && !first) add('new', o.key, o.name)
    else if (was && !was.online) add('online', o.key, o.name)
    state.seen[o.key] = {
      name: o.name, folder: o.folder, projectId: o.projectId, ide: o.ide,
      firstSeen: was?.firstSeen || new Date(now).toISOString(), lastSeen: now, online: true,
      account: o.account ? { email: o.account.email, name: o.account.name } : was?.account || null,
    }
  }
  for (const [key, s] of Object.entries(state.seen)) {
    if (liveKeys.has(key) || !s.online || now - s.lastSeen < graceMs) continue
    state.seen[key] = { ...s, online: false }
    add('offline', key, s.name)
  }
  state.log = state.log.slice(-keep)
  return { state, events }
}

export function readState(file = DETECT_FILE) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'))
    return s && s.v === 1 && typeof s.seen === 'object' && Array.isArray(s.log) ? s : null
  } catch {
    return null
  }
}

export function writeState(file = DETECT_FILE, state) {
  writeAtomic(file, `${JSON.stringify(state, null, 2)}\n`)
}
```

`writeAtomic(file, text)` (`atomic-write.mjs:25`) creates the folder when it is missing. Add `&& node --check detect-store.mjs` to `checkList`.

- [ ] **Step 4: Run the tests**

Run: `node --test test/detect-store.test.mjs && npm run check`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add detect-store.mjs package.json test/detect-store.test.mjs
git commit -m "Remember detected orchestrations and note when one is new, offline or back online"
```

---

### Task 5: The scan timer and GET /api/detected

**Files:**
- Create: `detect-routes.mjs`
- Modify: `server.mjs` (import near line 55; construct near line 902; dispatch next to `projectRoute`; start after listen)
- Modify: `package.json`
- Test: `test/detect-routes.test.mjs`

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces: `makeDetectRoute({ scan, file, now, port, everyMs = 10000 }) -> { handle(req, res, url) -> Promise<boolean>, tick() -> Promise<void>, start(), stop() }`. `GET /api/detected?since=<seq>` answers `{ seq, orchestrations: Orchestration[] (live, with usage) + offline remembered ones as { key, name, folder, projectId, ide, online: false, lastSeen, account }, events: Event[] with seq > since }`. Without `since`, `events` is `[]`.

- [ ] **Step 1: Write the failing test**

```js
// test/detect-routes.test.mjs
// detect-routes.mjs: the scan on a timer and GET /api/detected, with its Host check, and never on the phone server.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeDetectRoute } from '../detect-routes.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const O = (key, extra = {}) => ({ key, name: key, folder: `c:/w/${key}`, projectId: null, ide: null, current: false, agents: [{ name: 'Master', status: 'busy' }], busy: 1, account: { id: 'u', email: 'me@x.com', name: 'Me', org: null }, usage: { session: { pct: 48, resetsAt: null }, week: { pct: 22, resetsAt: null }, fetchedAt: null }, ...extra })

function setup(lists) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dr-')), 'detected.json')
  let i = 0
  let t = 1_000_000
  const route = makeDetectRoute({ scan: async () => lists[Math.min(i++, lists.length - 1)], file, now: () => (t += 20_000), port: 4317 })
  return { route, file }
}
function call(route, url, host = '127.0.0.1:4317') {
  return new Promise(resolve => {
    const res = { code: 0, body: '', writeHead(c) { this.code = c }, end(b) { this.body = b; resolve(this) } }
    route.handle({ method: 'GET', headers: { host } }, res, new URL(url, 'http://127.0.0.1:4317')).then(hit => { if (!hit) resolve(null) })
  })
}

test('the list carries live orchestrations with usage, and events after `since`', async () => {
  const { route } = setup([[O('flinki')], [O('flinki'), O('odyssey')]])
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

test('without since, no events (a page that just opened does not replay old toasts)', async () => {
  const { route } = setup([[O('flinki')], [O('flinki'), O('odyssey')]])
  await route.tick()
  await route.tick()
  const j = JSON.parse((await call(route, '/api/detected')).body)
  assert.deepEqual(j.events, [])
  assert.equal(j.seq, 1)
})

test('an orchestration that went offline stays in the list, marked offline, without usage', async () => {
  const { route } = setup([[O('flinki'), O('odyssey')], [O('flinki')], [O('flinki')]])
  await route.tick()
  await route.tick()
  await route.tick()
  const j = JSON.parse((await call(route, '/api/detected?since=0')).body)
  const od = j.orchestrations.find(o => o.key === 'odyssey')
  assert.equal(od.online, false)
  assert.equal(od.usage, undefined)
  assert.ok(j.events.some(e => e.kind === 'offline' && e.key === 'odyssey'))
})

test('a request for another Host is refused', async () => {
  const { route } = setup([[O('flinki')]])
  await route.tick()
  const r = await call(route, '/api/detected', 'evil.example:4317')
  assert.equal(r.code, 403)
})

test('other paths are not this route', async () => {
  const { route } = setup([[]])
  assert.equal(await route.handle({ method: 'GET', headers: { host: '127.0.0.1:4317' } }, {}, new URL('http://127.0.0.1:4317/api/pulse')), false)
})

test('a failing scan keeps the last list instead of marking everything offline', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dr-')), 'detected.json')
  let n = 0
  const route = makeDetectRoute({ scan: async () => { if (n++) throw new Error('disk'); return [O('flinki')] }, file, now: () => 1_000_000 + n * 60_000, port: 4317 })
  await route.tick()
  await route.tick()
  const j = JSON.parse((await call(route, '/api/detected')).body)
  assert.equal(j.orchestrations[0].online, true)
})

test('the phone server never serves it, and the server wires it in', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(HERE, '..', 'phone-server.mjs'), 'utf8'), /detected/)
  const server = fs.readFileSync(path.join(HERE, '..', 'server.mjs'), 'utf8')
  assert.match(server, /makeDetectRoute\(/)
  assert.match(server, /detectRoute\.handle\(/)
  assert.match(server, /detectRoute\.start\(\)/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/detect-routes.test.mjs`
Expected: FAIL with `Cannot find module '../detect-routes.mjs'`.

- [ ] **Step 3: Write `detect-routes.mjs`**

```js
// Orchestration detection, the server half: a scan every 10 seconds (claude-registry.mjs, claude-account.mjs,
// orchestration-detect.mjs), its events remembered (detect-store.mjs), and the page's one read:
//
//   GET /api/detected[?since=<seq>]  -> { seq, orchestrations, events }
//     orchestrations  live ones (with agents, account and usage), then remembered offline ones (no usage)
//     events          new, online and offline events after `since`; none without `since`
//
// The scan runs on its own timer, not on a page's read, so an IDE opened while no page is open still becomes an
// event the next page shows. ⚠️ The answer carries the account email: it is served only to a Host of this machine
// (hostAllowed, against DNS rebinding) and never by phone-server.mjs.
//
//   makeDetectRoute({ scan, file, now?, port, everyMs? }) -> { handle(req, res, url), tick(), start(), stop() }
import { step, readState, writeState } from './detect-store.mjs'
import { hostAllowed } from './local-origin.mjs'

export function makeDetectRoute({ scan, file, now = () => Date.now(), port, everyMs = 10_000 }) {
  let state = readState(file)
  let live = []
  let timer = null

  async function tick() {
    let list
    try {
      list = await scan()
    } catch {
      return // a failed read is not "everything closed": keep the last list
    }
    live = list
    const r = step(state, live, now())
    state = r.state
    try {
      writeState(file, state)
    } catch { /* kept in memory; written on the next tick */ }
  }

  function body(since) {
    const liveKeys = new Set(live.map(o => o.key))
    const offline = Object.entries(state?.seen || {})
      .filter(([key, s]) => !liveKeys.has(key) && !s.online)
      .map(([key, s]) => ({ key, name: s.name, folder: s.folder, projectId: s.projectId, ide: s.ide, online: false, lastSeen: new Date(s.lastSeen).toISOString(), account: s.account, agents: [], busy: 0 }))
    const events = Number.isInteger(since) ? (state?.log || []).filter(e => e.seq > since) : []
    return { seq: state?.seq || 0, orchestrations: [...live.map(o => ({ ...o, online: true })), ...offline], events }
  }

  async function handle(req, res, url) {
    if (url.pathname !== '/api/detected') return false
    const send = (code, data) => {
      res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify(data))
    }
    if (!hostAllowed(req.headers.host, typeof port === 'function' ? port() : port)) return send(403, { error: 'Only this machine can read this.' }), true
    if (req.method !== 'GET') return send(405, { error: 'GET only.' }), true
    const raw = url.searchParams.get('since')
    const since = raw === null ? null : Number.parseInt(raw, 10)
    send(200, body(Number.isInteger(since) ? since : null))
    return true
  }

  return {
    handle,
    tick,
    start() {
      if (timer) return
      void tick()
      timer = setInterval(() => void tick(), everyMs)
      timer.unref?.()
    },
    stop() {
      clearInterval(timer)
      timer = null
    },
  }
}
```

- [ ] **Step 4: Wire it into `server.mjs`**

Near the other imports (line 55):

```js
import { makeDetectRoute } from './detect-routes.mjs'
import { readSessions, readIdeLocks } from './claude-registry.mjs'
import { accountFor } from './claude-account.mjs'
import { group } from './orchestration-detect.mjs'
import { DETECT_FILE } from './detect-store.mjs'
```

Next to `const projectRoute = makeProjectRoutes({` (line 902), add:

```js
// Other orchestrations running on this machine (detect-routes.mjs): Claude Code sessions in other IDE windows,
// grouped by project folder, with the account and usage that runs each.
const detectRoute = makeDetectRoute({
  file: DETECT_FILE,
  port: PORT,
  scan: async () => {
    const [sessions, locks] = await Promise.all([readSessions({ claudeDirs: CLAUDE_DIRS }), readIdeLocks({ claudeDirs: CLAUDE_DIRS })])
    const dirs = [...new Set(sessions.map(s => s.claudeDir))]
    const accounts = new Map(await Promise.all(dirs.map(async d => [d, await accountFor(d)])))
    return group({ sessions, locks, projects: detectProjects(), currentId: CURRENT_PROJECT?.id, accounts })
  },
})
```

with `detectProjects()` defined just above it, using exports that already exist in `project-store.mjs` (`readProjects`, `effectiveStore`, `projectRaw`, `CONFIG_JSON`):

```js
/** The dashboard's projects as detection matches them: id, name, repo folder and how sessions are recognised. */
function detectProjects() {
  let base = {}
  try { base = JSON.parse(readFileSync(CONFIG_JSON, 'utf8')) } catch { /* no config.json: the store alone */ }
  const store = effectiveStore(readProjects(), base)
  return store.projects.map(p => {
    const raw = projectRaw(base, store, p)
    return { id: p.id, name: p.name, repo: raw.repo || '', sessionCwdMatch: raw.sessionCwdMatch || '' }
  })
}
```

(Import `readFileSync` from `node:fs` and the project-store names if `server.mjs` does not already; check the existing imports first and reuse them.) In the request handler, next to where `projectRoute` is dispatched, add `if (await detectRoute.handle(req, res, url)) return`. Right after the server starts listening (search `restart.mjs` usage in `server.mjs` for the listen callback), add `detectRoute.start()`. Add `&& node --check detect-routes.mjs` to `checkList`.

- [ ] **Step 5: Run the tests**

Run: `node --test test/detect-routes.test.mjs && npm run check && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add detect-routes.mjs server.mjs package.json test/detect-routes.test.mjs
git commit -m "Scan for other orchestrations every 10 seconds and serve them to this machine only"
```

---

### Task 6: Toasts for new, online and offline orchestrations

**Files:**
- Create: `public/detect-watch.js`
- Modify: `public/notify.js:314-326` (`runAction`: one `run` case), `public/index.html` (after `notify.js`), `package.json`
- Test: `test/detect-ui.test.mjs` (this task creates it; Tasks 7 to 9 add to it)

**Interfaces:**
- Consumes: `GET /api/detected`; `window.Notifier.toast(html, { kind, action, sticky })` and `window.Notifier.desktop(title, body, onClick)` (existing, `notify.js:483`).
- Produces: `window.DetectWatch = { messages(events), last() }`; a `detected` CustomEvent on `document` with `detail = { orchestrations, seq }` after every poll.

- [ ] **Step 1: Write the failing test**

```js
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

test('the watcher remembers the last event it showed, guarded', () => {
  const js = read('detect-watch.js')
  assert.match(js, /try\s*\{[^}]*localStorage\.getItem/s)
  assert.match(js, /try\s*\{[^}]*localStorage\.setItem/s)
  assert.match(js, /\/api\/detected/)
})

test('a toast button can run a function', () => {
  assert.match(read('notify.js'), /case 'run':/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/detect-ui.test.mjs`
Expected: FAIL with `ENOENT` for `detect-watch.js`.

- [ ] **Step 3: Add the `run` action to `public/notify.js`**

In `runAction(a)`, after `case 'unarchive': ...`:

```js
      case 'run': return typeof a.run === 'function' ? a.run() : undefined // a feature's own button (detect-watch.js: Add as project)
```

- [ ] **Step 4: Write `public/detect-watch.js`**

```js
// Orchestration detection, the toasts (the user, 2026-11-28: notify "New agent orchestration detected"; when the
// IDE closes it goes offline, and when it opens again it "says that that agent orchestration is online").
// Polls GET /api/detected every 10 s with ?since=<the last event this browser showed>, so each event is shown once
// per browser, and a browser opening the page for the first time starts from now (no replay of old toasts).
// After each poll it sends a `detected` event on the document ({ orchestrations, seq }) that orch-cards.js and
// project-usage.js draw from, so there is ONE poll.
//
//   PURE: DetectWatch.messages(events) -> [{ seq, key, title, body, html, add }]
//   DOM:  DetectWatch.last() -> the last { orchestrations, seq } read
(() => {
  const POLL_MS = 10_000
  const KEY = 'detect.seenSeq'
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  function messages(events) {
    return (events || []).map(e => {
      const name = String(e.name || 'An orchestration')
      if (e.kind === 'new') return { seq: e.seq, key: e.key, title: 'New agent orchestration detected', body: `${name} is running Claude agents.`, html: `<b>New agent orchestration detected</b><br>${esc(name)} is running Claude agents.`, add: true }
      const state = e.kind === 'online' ? 'online' : 'offline'
      return { seq: e.seq, key: e.key, title: `${name} orchestration is ${state}`, body: state === 'online' ? 'Its IDE is open again.' : 'Its IDE was closed.', html: `<b>${esc(name)}</b> orchestration is ${state}.`, add: false }
    })
  }

  let latest = { orchestrations: [], seq: 0 }
  window.DetectWatch = { messages, last: () => latest }
  if (!window.document?.addEventListener) return

  const remembered = () => {
    try {
      const v = Number.parseInt(localStorage.getItem(KEY), 10)
      return Number.isInteger(v) ? v : null
    } catch {
      return null
    }
  }
  const remember = seq => {
    try { localStorage.setItem(KEY, String(seq)) } catch { /* shown again next visit at worst */ }
  }

  async function poll() {
    const since = remembered()
    let j
    try {
      const r = await fetch(since === null ? '/api/detected' : `/api/detected?since=${since}`)
      if (!r.ok) return
      j = await r.json()
    } catch {
      return
    }
    latest = { orchestrations: j.orchestrations || [], seq: j.seq || 0 }
    document.dispatchEvent(new CustomEvent('detected', { detail: latest }))
    for (const m of messages(j.events)) {
      const orch = latest.orchestrations.find(o => o.key === m.key)
      const action = m.add && orch && !orch.projectId && window.DetectAdd ? { label: 'Add as project', kind: 'run', run: () => window.DetectAdd.open(orch) } : undefined
      window.Notifier?.toast(m.html, { kind: 'agent', action, sticky: m.add })
      window.Notifier?.desktop(m.title, m.body, action ? action.run : null)
    }
    remember(latest.seq)
  }

  poll()
  setInterval(poll, POLL_MS)
})()
```

Check how `toast` in `notify.js` renders `action` (search `action.label`); if it calls `runAction(action)` on click, the `run` case above handles it. Add `<script src="detect-watch.js"></script>` right after `<script src="notify.js"></script>` in `public/index.html`; add `&& node --check public/detect-watch.js` to `checkList`.

- [ ] **Step 5: Run the tests**

Run: `node --test test/detect-ui.test.mjs && npm run check && npm test`
Expected: PASS (the Task 7 to 9 tests do not exist yet).

- [ ] **Step 6: Commit**

```bash
git add public/detect-watch.js public/notify.js public/index.html package.json test/detect-ui.test.mjs
git commit -m "Tell the user when an orchestration is detected, goes offline or comes back online"
```

---

### Task 7: Add a detected orchestration as a project, cloning an orchestration

**Files:**
- Create: `public/detect-add.js`, `public/detect.css`
- Modify: `public/index.html`, `package.json`
- Test: `test/detect-ui.test.mjs` (append)

**Interfaces:**
- Consumes: `GET /api/projects` (`{ current: { id, name }, projects: [{ id, name, orchestration: { id, name } | null }] }`), `GET /api/orchestrations` (the bank list; read `bank-routes.mjs`/`projects-routes.mjs` `bankList` for its exact shape: entries with `id` and `name`), `POST /api/projects { name, repo, sessionCwdMatch, start }`.
- Produces: `window.DetectAdd = { body(orch, form), dialogHtml(orch, ctx), open(orch) }`.

- [ ] **Step 1: Append the failing tests**

```js
test('Add as project posts the folder, its name and the orchestration to clone; the default clones this dashboard', () => {
  const A = load('detect-add.js').DetectAdd
  const orch = { key: 'c:/w/odyssey', name: 'Odyssey', folder: 'c:/w/odyssey' }
  assert.deepEqual(plain(A.body(orch, { name: ' Odyssey ', start: 'same' })), { name: 'Odyssey', repo: 'c:/w/odyssey', sessionCwdMatch: 'odyssey', start: 'same' })
  assert.deepEqual(plain(A.body(orch, { name: 'Ody', start: 'o1234abcd' })).start, 'o1234abcd')
})

test('the dialog offers the current project orchestration first, then the bank, names escaped', () => {
  const A = load('detect-add.js').DetectAdd
  const html = A.dialogHtml({ name: 'Ody<b>', folder: 'c:/w/odyssey' }, { current: { name: 'Flinki', orchestration: 'Flinki agent orchestration' }, bank: [{ id: 'o1234abcd', name: 'Lean <i>' }] })
  assert.ok(html.indexOf('value="same"') < html.indexOf('value="o1234abcd"'))
  assert.match(html, /Same as Flinki \(Flinki agent orchestration\)/)
  assert.ok(!html.includes('<b>') && !html.includes('<i>'))
  assert.match(html, /role="dialog"/)
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test test/detect-ui.test.mjs`
Expected: FAIL with `ENOENT` for `detect-add.js`.

- [ ] **Step 3: Write `public/detect-add.js`**

```js
// Add a detected orchestration as a project (the user, 2026-11-28: "will add that as project 2"; "i'm currently using
// Flinki agent orchestration ... this is my default orchestration already, so the orchestration name should be
// associated with the project and can be cloned to another project"). A small in-page dialog: the name (the folder
// name by default), the folder (fixed), and which orchestration the new project starts with: the one this
// dashboard's project uses now (cloned, the default) or any saved in the Orchestration bank. It posts to the
// existing POST /api/projects (projects-routes.mjs), which copies that orchestration into the new project and
// records which bank entry it came from, so the name stays with the project. It never switches project: the toast
// after it offers Switch.
//
//   PURE: DetectAdd.body(orch, { name, start }), DetectAdd.dialogHtml(orch, { current, bank })
//   DOM:  DetectAdd.open(orch)
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const lastPart = f => String(f || '').replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop()

  const body = (orch, { name, start }) => ({ name: String(name || orch.name).trim(), repo: orch.folder, sessionCwdMatch: lastPart(orch.folder), start: start || 'same' })

  function dialogHtml(orch, { current, bank }) {
    const same = `Same as ${current?.name || 'this project'}${current?.orchestration ? ` (${current.orchestration})` : ''}`
    const opts = [`<option value="same">${esc(same)}</option>`, ...(bank || []).map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`)].join('')
    return `<div class="dt-veil"><form class="dt-dialog" role="dialog" aria-modal="true" aria-labelledby="dtTitle">
        <h2 id="dtTitle">Add ${esc(orch.name)} as a project</h2>
        <label>Name<input name="name" maxlength="40" value="${esc(orch.name)}" required></label>
        <label>Folder<input value="${esc(orch.folder)}" readonly></label>
        <label>Orchestration<select name="start">${opts}</select></label>
        <p class="dt-note">The orchestration is copied into the new project. The dashboard stays on ${esc(current?.name || 'this project')} until you switch.</p>
        <p class="dt-error" role="alert" hidden></p>
        <div class="dt-buttons"><button type="button" data-dt-cancel>Cancel</button><button type="submit" class="primary">Add project</button></div>
      </form></div>`
  }

  async function open(orch) {
    let projects = null
    let bank = []
    try {
      projects = await (await fetch('/api/projects')).json()
      const b = await (await fetch('/api/orchestrations')).json()
      bank = Array.isArray(b?.entries) ? b.entries : []
    } catch { /* the dialog still works with the default */ }
    const cur = projects?.projects?.find(p => p.current)
    const host = document.createElement('div')
    host.innerHTML = dialogHtml(orch, { current: { name: cur?.name, orchestration: cur?.orchestration?.name }, bank })
    const veil = host.firstElementChild
    document.body.append(veil)
    const form = veil.querySelector('form')
    const opener = document.activeElement
    const close = () => { veil.remove(); opener?.focus?.() }
    form.querySelector('input[name="name"]').focus()
    veil.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close() } })
    veil.querySelector('[data-dt-cancel]').addEventListener('click', close)
    form.addEventListener('submit', async e => {
      e.preventDefault()
      const data = Object.fromEntries(new FormData(form))
      const r = await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(orch, data)) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        const err = form.querySelector('.dt-error')
        err.textContent = j.error || `Not added (${r.status}).`
        err.hidden = false
        return
      }
      close()
      window.ProjectMenu?.reload?.()
      const added = j.project || j.projects?.find?.(p => p.name === data.name)
      const action = added && window.ProjectMenu?.switchTo ? { label: 'Switch', kind: 'run', run: () => window.ProjectMenu.switchTo(added) } : undefined
      window.Notifier?.toast(`<b>${esc(data.name)}</b> is now a project.`, { kind: 'agent', action })
    })
  }

  window.DetectAdd = { body, dialogHtml, open }
})()
```

Read `add()` in `projects-routes.mjs` (from line 160) to see what the 200 answer contains, and use its project field in place of the `j.project || ...` guess. Read `bankList` for the bank list shape and use its entries field.

- [ ] **Step 4: Write `public/detect.css` (dialog part)**

```css
/* Orchestration detection (detect-add.js, orch-cards.js, project-usage.js). Colours only from styles.css tokens. */
.dt-veil { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: var(--overlay); padding: 16px; }
.dt-dialog { width: min(440px, 100%); display: flex; flex-direction: column; gap: 12px; padding: 20px; border-radius: var(--radius-card, 16px); border: 1px solid var(--line); background: var(--surface); box-shadow: var(--shadow); }
.dt-dialog h2 { margin: 0; font-size: 16px; font-weight: 600; }
.dt-dialog label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
.dt-dialog input, .dt-dialog select { font: inherit; color: var(--ink); background: var(--surface-2); border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; }
.dt-dialog input[readonly] { color: var(--muted); font-family: var(--mono); font-size: 12px; }
.dt-note { margin: 0; font-size: 12.5px; color: var(--muted); }
.dt-error { margin: 0; color: var(--bad); font-size: 13px; }
.dt-buttons { display: flex; justify-content: flex-end; gap: 8px; }
```

Add `<link rel="stylesheet" href="detect.css">` after `projects.css`; add `<script src="detect-add.js"></script>` before `detect-watch.js`; add `&& node --check public/detect-add.js` to `checkList`.

- [ ] **Step 5: Expose `switchTo` in `public/project-menu.js`**

Next to `window.ProjectMenu.reload = load` add `window.ProjectMenu.switchTo = switchTo`.

- [ ] **Step 6: Run the tests**

Run: `node --test test/detect-ui.test.mjs && npm run check && npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add public/detect-add.js public/detect.css public/project-menu.js public/index.html package.json test/detect-ui.test.mjs
git commit -m "Add a detected orchestration as a project with a clone of an orchestration"
```

---

### Task 8: Every orchestration side by side on the Agents page

**Files:**
- Create: `public/orch-cards.js`
- Modify: `public/agents-page.js` (`mount()`: one container and one create call), `public/detect.css` (append), `public/index.html`, `package.json`
- Test: `test/detect-ui.test.mjs` (append)

**Interfaces:**
- Consumes: the `detected` event (Task 6), `DetectAdd.open` (Task 7), `ProjectMenu.switchTo` and `ProjectMenu.data()`.
- Produces: `window.OrchCards = { cardsHtml(list), create(el) }`.

- [ ] **Step 1: Append the failing tests**

```js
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

test('no orchestration running: no row at all', () => {
  assert.equal(load('orch-cards.js').OrchCards.cardsHtml([]), '')
})

test('the Agents page has the row above its brief', () => {
  const js = read('agents-page.js')
  assert.match(js, /id="plOrchs"/)
  assert.match(js, /OrchCards\?*\.create\(/)
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test test/detect-ui.test.mjs`
Expected: FAIL with `ENOENT` for `orch-cards.js`.

- [ ] **Step 3: Write `public/orch-cards.js`**

```js
// Every orchestration running on this machine, side by side, at the top of the Agents page (the user, 2026-11-28:
// "the user can simultaneously see the orchestration and what claude account is running that orchestration").
// One card each: the name (hover or focus it for the usage card, project-usage.js), online or offline, the IDE, the
// Claude account, and its agents with a green dot while busy. This dashboard's own project is first and marked.
// A card for a project the dashboard knows offers Switch; one it does not know offers Add as project.
// The full diagram stays this project's: seeing another's is Switch (one project per server process).
//
//   PURE: OrchCards.cardsHtml(list) -> string ('' when the list is empty)
//   DOM:  OrchCards.create(el)   redraws on every `detected` event (detect-watch.js)
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const ago = iso => {
    const ms = Date.now() - Date.parse(iso)
    if (!(ms >= 0)) return ''
    const m = Math.round(ms / 60_000)
    return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`
  }

  function card(o) {
    const state = o.online ? `<span class="oc-state on">online</span>` : `<span class="oc-state">offline${o.lastSeen ? ` · ${esc(ago(o.lastSeen))}` : ''}</span>`
    const who = o.account ? `<span class="oc-who">${esc(o.account.name || o.account.email)}</span>` : ''
    const agents = (o.agents || []).map(a => `<li><span class="oc-dot ${a.status === 'busy' ? 'busy' : 'idle'}" aria-hidden="true"></span>${esc(a.name)}<span class="oc-sr"> ${a.status === 'busy' ? 'working' : 'idle'}</span></li>`).join('')
    const act = o.current ? '<span class="oc-tag">This dashboard</span>'
      : o.projectId ? `<button type="button" class="oc-act" data-oc-switch="${esc(o.projectId)}">Switch</button>`
      : `<button type="button" class="oc-act" data-oc-add="${esc(o.key)}">Add as project</button>`
    return `<article class="oc-card${o.online ? '' : ' offline'}${o.current ? ' current' : ''}" data-glow>
        <div class="oc-head"><button type="button" class="oc-name" data-usage-key="${esc(o.key)}">${esc(o.name)}</button>${act}</div>
        <div class="oc-meta">${state}${o.ide ? `<span>${esc(o.ide)}</span>` : ''}${who}</div>
        ${agents ? `<ul class="oc-agents">${agents}</ul>` : ''}
      </article>`
  }

  const cardsHtml = list => (list?.length ? list.map(card).join('') : '')

  function create(el) {
    let list = window.DetectWatch?.last().orchestrations || []
    const paint = () => {
      el.innerHTML = cardsHtml(list)
      el.hidden = !list.length
    }
    document.addEventListener('detected', e => { list = e.detail?.orchestrations || []; paint() })
    el.addEventListener('click', e => {
      const add = e.target.closest('[data-oc-add]')
      if (add) return window.DetectAdd?.open(list.find(o => o.key === add.dataset.ocAdd))
      const sw = e.target.closest('[data-oc-switch]')
      if (!sw) return
      const p = window.ProjectMenu?.data?.()?.projects?.find(x => x.id === sw.dataset.ocSwitch)
      if (p) window.ProjectMenu.switchTo(p)
    })
    paint()
    return { paint }
  }

  window.OrchCards = { cardsHtml, create }
})()
```

- [ ] **Step 4: Put the row on the Agents page**

In `public/agents-page.js` `mount()`, make this the first child of `.pl-main`:

```html
        <section class="oc-row" id="plOrchs" aria-label="Orchestrations on this machine" hidden></section>
```

and after the brief or strips are created:

```js
    // every orchestration on this machine, side by side (orch-cards.js, fed by detect-watch.js)
    window.OrchCards?.create(section.querySelector('#plOrchs'))
```

Append to `public/detect.css`:

```css
/* The orchestration cards (orch-cards.js): a row that wraps, one column on a phone. */
.oc-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; margin-bottom: 16px; }
.oc-card { display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: var(--radius-card, 16px); border: 1px solid var(--line); background: var(--surface); }
.oc-card.current { border-color: var(--line-hi, var(--line-strong)); }
.oc-card.offline { opacity: .6; }
.oc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.oc-name { all: unset; cursor: default; font-weight: 600; font-size: 14.5px; border-radius: 6px; }
.oc-name:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.oc-tag { font: 11.5px var(--mono); color: var(--muted); }
.oc-act { font: inherit; font-size: 12.5px; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface-2); color: var(--ink); cursor: pointer; }
.oc-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font: 12px var(--mono); color: var(--muted); }
.oc-state.on { color: var(--ok); }
.oc-agents { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12.5px; }
.oc-agents li { display: inline-flex; align-items: center; gap: 6px; }
.oc-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--idle); }
.oc-dot.busy { background: var(--ok); }
/* read out, not shown: the dot colour said as a word */
.oc-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
```

Add `<script src="orch-cards.js"></script>` after `detect-watch.js`; add `&& node --check public/orch-cards.js` to `checkList`.

- [ ] **Step 5: Run the tests**

Run: `node --test test/detect-ui.test.mjs && npm run check && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add public/orch-cards.js public/agents-page.js public/detect.css public/index.html package.json test/detect-ui.test.mjs
git commit -m "Show every orchestration on this machine side by side on the Agents page"
```

---

### Task 9: Hover a project name for its account, session and weekly usage

**Files:**
- Create: `public/project-usage.js`
- Modify: `public/project-menu.js` (`buttonHtml` and `menuHtml`: a `data-usage-key` on each project name), `public/detect.css` (append), `public/index.html`, `package.json`
- Test: `test/detect-ui.test.mjs` (append)

**Interfaces:**
- Consumes: `DetectWatch.last()` and the `detected` event; `data-usage-key` (an orchestration key) or `data-usage-project` (a project id) on any element.
- Produces: `window.ProjectUsage = { cardHtml(orch, now), find(list, { key, project }) }`.

- [ ] **Step 1: Append the failing tests**

```js
test('the usage card: account, session and weekly use with their resets, and when it was read', () => {
  const U = load('project-usage.js').ProjectUsage
  const now = Date.parse('2026-11-28T10:00:00.000Z')
  const html = U.cardHtml({ name: 'Odyssey', online: true, ide: 'Antigravity', account: { name: 'Me', email: 'me@x.com', org: 'Org' }, usage: { session: { pct: 48, resetsAt: '2026-11-28T12:30:00.000Z' }, week: { pct: 22, resetsAt: '2026-12-01T00:00:00.000Z' }, fetchedAt: '2026-11-28T09:58:00.000Z' } }, now)
  assert.match(html, /me@x\.com/)
  assert.match(html, /Session[^<]*<\/span><span[^>]*>48%/)
  assert.match(html, /Weekly[^<]*<\/span><span[^>]*>22%/)
  assert.match(html, /resets in 2 h 30 min/)
  assert.match(html, /resets in 2 days/)
  assert.match(html, /read 2 min ago/)
  assert.match(html, /role="tooltip"/)
})

test('no usage cached for this account: the card says so instead of showing zero', () => {
  const U = load('project-usage.js').ProjectUsage
  const html = U.cardHtml({ name: 'X', online: true, account: { email: 'me@x.com' }, usage: null }, Date.now())
  assert.match(html, /No usage read yet for this account/)
  assert.doesNotMatch(html, /0%/)
})

test('find: by orchestration key, or by project id for the rail project menu', () => {
  const U = load('project-usage.js').ProjectUsage
  const list = [{ key: 'c:/w/f', projectId: 'flinki-v2' }, { key: 'c:/w/o', projectId: null }]
  assert.equal(U.find(list, { key: 'c:/w/o' }).key, 'c:/w/o')
  assert.equal(U.find(list, { project: 'flinki-v2' }).key, 'c:/w/f')
  assert.equal(U.find(list, { project: 'nope' }), null)
})

test('the rail project names carry their project id for the hover card', () => {
  assert.match(read('project-menu.js'), /data-usage-project=/)
})
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test test/detect-ui.test.mjs`
Expected: FAIL with `ENOENT` for `project-usage.js`.

- [ ] **Step 3: Write `public/project-usage.js`**

```js
// The usage card (the user, 2026-11-28: "upon hovering on that project name it should also show their usage session
// and weekly"). Hovering or focusing any element with data-usage-key (an orchestration card name, orch-cards.js) or
// data-usage-project (a project name in the rail's Project menu, project-menu.js) shows a small card: the Claude
// account, Session (the 5 hour limit) and Weekly use with when each resets, and how long ago Claude Code read them.
// Figures come from the last detection poll (detect-watch.js); nothing is fetched on hover.
// Keyboard: it shows on focus and hides on blur and on Escape. It is a tooltip (role=tooltip, aria-describedby).
//
//   PURE: ProjectUsage.cardHtml(orch, now) -> string, ProjectUsage.find(list, { key, project }) -> orch | null
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const span = ms => {
    const m = Math.max(0, Math.round(ms / 60_000))
    if (m < 60) return `${m} min`
    if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
    const d = Math.floor(m / 1440)
    return d === 1 ? '1 day' : `${d} days`
  }

  function row(label, lim, now) {
    if (!lim) return `<div class="pu-row"><span>${label}</span><span class="pu-pct">no figure</span></div>`
    const reset = lim.resetsAt ? `<span class="pu-reset">resets in ${span(Date.parse(lim.resetsAt) - now)}</span>` : ''
    return `<div class="pu-row"><span>${label}</span><span class="pu-pct">${lim.pct}%</span>${reset}
      <span class="pu-bar" aria-hidden="true"><span style="width:${Math.min(100, Math.max(0, lim.pct))}%"></span></span></div>`
  }

  function cardHtml(o, now = Date.now()) {
    const a = o.account
    const who = a ? `<div class="pu-who"><b>${esc(a.name || a.email)}</b>${a.email && a.name ? `<span>${esc(a.email)}</span>` : ''}${a.org ? `<span>${esc(a.org)}</span>` : ''}</div>` : '<div class="pu-who"><b>No Claude account found</b></div>'
    const u = o.usage
    const body = u
      ? `${row('Session', u.session, now)}${row('Weekly', u.week, now)}${u.fetchedAt ? `<div class="pu-read">read ${span(now - Date.parse(u.fetchedAt))} ago</div>` : ''}`
      : '<div class="pu-read">No usage read yet for this account. Claude Code reads it while a session runs.</div>'
    return `<div class="pu-card" role="tooltip" id="puCard"><div class="pu-title">${esc(o.name)}${o.online === false ? ' · offline' : ''}</div>${who}${body}</div>`
  }

  const find = (list, { key, project }) => (list || []).find(o => (key && o.key === key) || (project && o.projectId === project)) || null

  window.ProjectUsage = { cardHtml, find }
  if (!window.document?.addEventListener) return

  let shown = null
  const hide = () => {
    shown?.card.remove()
    shown?.el.removeAttribute('aria-describedby')
    shown = null
  }
  function show(el) {
    const o = find(window.DetectWatch?.last().orchestrations, { key: el.dataset.usageKey, project: el.dataset.usageProject })
    if (!o) return
    hide()
    const holder = document.createElement('div')
    holder.innerHTML = cardHtml(o)
    const card = holder.firstElementChild
    document.body.append(card)
    const r = el.getBoundingClientRect()
    const w = card.offsetWidth
    card.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`
    card.style.top = `${r.bottom + 6}px`
    el.setAttribute('aria-describedby', 'puCard')
    shown = { el, card }
  }
  const target = e => e.target.closest?.('[data-usage-key], [data-usage-project]')
  document.addEventListener('pointerover', e => { const el = target(e); if (el && el !== shown?.el) show(el) })
  document.addEventListener('pointerout', e => { if (shown && target(e) === shown.el && !shown.el.contains(e.relatedTarget)) hide() })
  document.addEventListener('focusin', e => { const el = target(e); if (el) show(el) })
  document.addEventListener('focusout', e => { if (shown && target(e) === shown.el) hide() })
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && shown) hide() })
})()
```

- [ ] **Step 4: Mark the project names in `public/project-menu.js`**

In `buttonHtml` (the current project's name on the rail button) and in `menuHtml` (each project row's name), add `data-usage-project="${esc(p.id)}"` to the element that holds the project's name. Use the file's own escape helper. Keep every other attribute, class and keyboard behaviour exactly as it is.

Append to `public/detect.css`:

```css
/* The usage card (project-usage.js). */
.pu-card { position: fixed; z-index: 70; width: 260px; display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); box-shadow: var(--shadow); font-size: 12.5px; pointer-events: none; }
.pu-title { font-weight: 600; font-size: 13.5px; }
.pu-who { display: flex; flex-direction: column; gap: 1px; }
.pu-who span { color: var(--muted); font: 11.5px var(--mono); }
.pu-row { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; align-items: baseline; }
.pu-pct { font-weight: 600; text-align: right; }
.pu-reset { grid-column: 1 / -1; color: var(--muted); font: 11.5px var(--mono); }
.pu-bar { grid-column: 1 / -1; height: 4px; border-radius: 99px; background: var(--bar-lo, var(--surface-3)); overflow: hidden; }
.pu-bar > span { display: block; height: 100%; background: var(--accent); }
.pu-read { color: var(--muted); font-size: 11.5px; }
```

Add `<script src="project-usage.js"></script>` after `orch-cards.js`; add `&& node --check public/project-usage.js` to `checkList`.

- [ ] **Step 5: Run the tests**

Run: `node --test test/detect-ui.test.mjs && npm run check && npm test`
Expected: PASS, including the existing `project-menu` tests (attributes added, nothing else changed).

- [ ] **Step 6: Commit**

```bash
git add public/project-usage.js public/project-menu.js public/detect.css public/index.html package.json test/detect-ui.test.mjs
git commit -m "Show the Claude account and its session and weekly usage when hovering a project name"
```

---

### Task 10: Check it end to end with a real second IDE window

**Files:** none changed unless a defect is found (then fix it with a test, in its own commit).

- [ ] **Step 1: Run a worktree server on a free port**

The live dashboard runs on 127.0.0.1:4317 from the main checkout; never stop it. In the worktree, copy `config.json` from the main checkout if missing, set `port` to `4328`, run `node server.mjs`, and confirm `curl -s http://127.0.0.1:4328/api/detected` answers with `orchestrations`. Do not print the response in a shared log: it carries the account email.

- [ ] **Step 2: Detection, with the IDE windows already open**

At the time of writing the user has Flinki and Odyssey open in Antigravity. Check in a browser at `http://127.0.0.1:4328/#/agents`:
- Two cards: Flinki first with This dashboard, Odyssey with Add as project; each lists its agents with busy dots; each names the account.
- Hovering each name shows Session and Weekly percentages with reset times, the same figures `/usage` shows in that Claude Code session (ask the user to compare; do not open the account file).
- Tab to a card name: the card shows on focus and Escape hides it.

- [ ] **Step 3: Events**

Ask the user to close the Odyssey IDE window. Within about 40 seconds a toast says `Odyssey orchestration is offline` and the card dims with offline and how long ago. Ask the user to open it again: a toast says `Odyssey orchestration is online`. To see `New agent orchestration detected`, ask the user to open any other folder in a new IDE window and start Claude Code there; the toast offers Add as project.

- [ ] **Step 4: Add as project**

From the toast or the card, Add as project: the dialog shows the folder, the name and `Same as Flinki (...)` first. Add it. Confirm in the rail Project menu that the new project is listed, that the dashboard did NOT switch, and that the new project shows the cloned orchestration name. Then remove that test project through Rename or remove so the user's list is as it was (ask the user first if they want to keep it).

- [ ] **Step 5: Privacy checks**

Run: `grep -rn "authToken" claude-registry.mjs detect-routes.mjs detect-store.mjs` and confirm it appears only in the comment. Run `node -e "const s=require('fs').readFileSync('data/detected.json','utf8');console.log(/authToken|primaryApiKey|\.key/.test(s))"` in the worktree: expected `false`. Confirm `curl -s -H "Host: evil.example:4328" http://127.0.0.1:4328/api/detected` answers 403.

- [ ] **Step 6: Full suite and stop the worktree server**

Run: `npm run check && npm test`
Expected: PASS. Then stop only the worktree's own `node server.mjs` by its PID.
