// Orchestration detection, the server half: a scan every 10 seconds (claude-registry.mjs, claude-account.mjs,
// orchestration-detect.mjs), its events remembered (detect-store.mjs), and the page's one read:
//
//   GET /api/detected[?since=<seq>]  -> { seq, orchestrations, events }
//     orchestrations  live ones (with agents, account and usage); then any folder this scan missed that the store
//                     still holds online (the 30 s grace), as last scanned, so one missed scan never drops a row;
//                     then remembered offline ones (no usage)
//     events          new, online and offline events after `since`; none without `since`, and none for a `since`
//                     past the current seq (detected.json was reset or broken): the page re-syncs on the seq it gets
//
// The scan runs on its own timer, not on a page's read, so an IDE opened while no page is open still becomes an
// event the next page shows. ⚠️ The answer carries the account email: it is served only to a Host of this machine
// (hostAllowed, against DNS rebinding) and never by phone-server.mjs.
//
// THE ACCOUNT CACHE: ~/.claude.json can be many MB, so a scan does not re-read it every 10 seconds. Each Claude
// folder's accountFor result is kept against its account file's modified time and read again only when that time
// changes. When the stat fails (no file, no access) it reads every round and keeps nothing.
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
    kept.set(dir, { mtimeMs, value })
    return value
  }
}

export function makeDetectRoute({ scan, file, now = () => Date.now(), port, everyMs = 10_000 }) {
  let state = readState(file)
  let live = []
  const lastLive = new Map() // key -> the orchestration as last scanned, kept while the store holds it online
  let timer = null

  async function tick() {
    let list
    try {
      list = await scan()
    } catch {
      return // a failed read is not "everything closed": keep the last list
    }
    live = list
    for (const o of live) lastLive.set(o.key, o)
    state = step(state, live, now()).state
    for (const key of lastLive.keys()) if (!state.seen[key]?.online) lastLive.delete(key) // offline: listed from the store
    try {
      writeState(file, state)
    } catch { /* kept in memory; written on the next tick */ }
  }

  function body(since) {
    const seq = state?.seq || 0
    const liveKeys = new Set(live.map(o => o.key))
    const missed = [...lastLive.values()].filter(o => !liveKeys.has(o.key) && state?.seen?.[o.key]?.online)
    const offline = Object.entries(state?.seen || {})
      .filter(([key, s]) => !liveKeys.has(key) && !s.online)
      .map(([key, s]) => ({ key, name: s.name, folder: s.folder, projectId: s.projectId, ide: s.ide, online: false, lastSeen: new Date(s.lastSeen).toISOString(), account: s.account, agents: [], busy: 0 }))
    const events = Number.isInteger(since) && since <= seq ? (state?.log || []).filter(e => e.seq > since) : []
    return { seq, orchestrations: [...[...live, ...missed].map(o => ({ ...o, online: true })), ...offline], events }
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
