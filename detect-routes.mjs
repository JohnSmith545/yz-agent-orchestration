// Orchestration detection, the server half: a scan every 10 seconds (claude-registry.mjs, claude-account.mjs,
// orchestration-detect.mjs), its events remembered (detect-store.mjs), and the page's one read:
//
//   GET /api/detected[?since=<seq>]  -> { seq, orchestrations, events }
//     orchestrations  live ones (with agents, account and usage); then any folder this scan missed that the store
//                     still holds online (the 30 s grace), as last scanned, so one missed scan never drops a row;
//                     then remembered offline ones (no usage): a project always, any other folder only when it
//                     was seen in the last 7 days (detect-store.mjs forgets it after 30)
//     account         only { email, name, org }: the account id stays on the server
//     events          new, online and offline events after `since`; none without `since`, and none for a `since`
//                     past the current seq (detected.json was reset or broken): the page re-syncs on the seq it gets
//
// The scan runs on its own timer, not on a page's read, so an IDE opened while no page is open still becomes an
// event the next page shows. ⚠️ The answer carries the account email: it is served only to a Host of this machine
// (hostAllowed, against DNS rebinding) and never by phone-server.mjs.
//
// THE ACCOUNT CACHE: ~/.claude.json can be many MB, so a scan does not re-read it every 10 seconds. Each Claude
// folder's accountFor result is kept against its account file's modified time and read again only when that time
// changes. When the stat fails (no file, no access) it reads every round and keeps nothing. A result with no account
// is never kept either: a file caught mid-write parses as nothing, and keeping that against its modified time would
// say No Claude account found until the file changed again.
//
// THE TICK: one at a time (a tick that starts while another still scans returns at once), and detected.json is
// written only when a step raised events, else at most once a minute, not on every 10 s round.
//
//   makeDetectRoute({ scan, file, now?, port, everyMs? }) -> { handle(req, res, url), tick(), start(), stop() }
//   makeAccountCache({ read?, stat? }) -> async accountOf(claudeDir), the same answer as accountFor(claudeDir)
import fsPromises from 'node:fs/promises'
import { accountFile, accountFor } from './claude-account.mjs'
import { step, readState, writeState } from './detect-store.mjs'
import { hostAllowed } from './local-origin.mjs'

export function makeAccountCache({ read = accountFor, stat = file => fsPromises.stat(file) } = {}) {
  const kept = new Map() // claudeDir -> { mtimeMs, value }
  return async function accountOf(dir) {
    let mtimeMs
    try {
      mtimeMs = (await stat(accountFile(dir))).mtimeMs
    } catch {
      kept.delete(dir)
      return read(dir) // accountFor answers a missing or unreadable file itself, with an empty result
    }
    const hit = kept.get(dir)
    if (hit && hit.mtimeMs === mtimeMs) return hit.value
    const value = await read(dir)
    if (value?.account) kept.set(dir, { mtimeMs, value })
    else kept.delete(dir)
    return value
  }
}

const WRITE_EVERY_MS = 60_000
const LIST_OFFLINE_MS = 7 * 86_400_000
/** The account as the page gets it: who, never the id. */
const who = a => (a ? { email: a.email ?? null, name: a.name ?? null, org: a.org ?? null } : null)

export function makeDetectRoute({ scan, file, now = () => Date.now(), port, everyMs = 10_000 }) {
  let state = readState(file)
  let live = []
  const lastLive = new Map() // key -> the orchestration as last scanned, kept while the store holds it online
  let timer = null
  let running = false
  let lastWrite = -Infinity
  let dirty = false // events not yet on disk (a failed write tries again on the next tick)

  async function tick() {
    if (running) return
    running = true
    try {
      let list
      try {
        list = await scan()
      } catch {
        return // a failed read is not "everything closed": keep the last list
      }
      live = list
      for (const o of live) lastLive.set(o.key, o)
      const at = now()
      const r = step(state, live, at)
      state = r.state
      if (r.events.length) dirty = true
      for (const key of lastLive.keys()) if (!state.seen[key]?.online) lastLive.delete(key) // offline: listed from the store
      if (!dirty && at - lastWrite < WRITE_EVERY_MS) return
      try {
        writeState(file, state)
        dirty = false
        lastWrite = at
      } catch { /* kept in memory; written on the next tick */ }
    } finally {
      running = false
    }
  }

  function body(since) {
    const seq = state?.seq || 0
    const at = now()
    const liveKeys = new Set(live.map(o => o.key))
    const missed = [...lastLive.values()].filter(o => !liveKeys.has(o.key) && state?.seen?.[o.key]?.online)
    const offline = Object.entries(state?.seen || {})
      .filter(([key, s]) => !liveKeys.has(key) && !s.online && (s.projectId || at - s.lastSeen <= LIST_OFFLINE_MS))
      .map(([key, s]) => ({ key, name: s.name, folder: s.folder, projectId: s.projectId, ide: s.ide, online: false, lastSeen: new Date(s.lastSeen).toISOString(), account: who(s.account), agents: [], busy: 0 }))
    const events = Number.isInteger(since) && since <= seq ? (state?.log || []).filter(e => e.seq > since) : []
    return { seq, orchestrations: [...[...live, ...missed].map(o => ({ ...o, online: true, account: who(o.account) })), ...offline], events }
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
      // a round that throws (a remembered file broken in a way readState lets through) is skipped: on a timer an
      // unhandled rejection would stop the whole dashboard
      const run = () => void tick().catch(() => {})
      run()
      timer = setInterval(run, everyMs)
      timer.unref?.()
    },
    stop() {
      clearInterval(timer)
      timer = null
    },
  }
}
