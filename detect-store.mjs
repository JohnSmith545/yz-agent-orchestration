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
//   - forgotten  a folder that is offline, is not a project and was last seen more than dropMs (30 days) ago is
//                deleted, so folders opened once do not pile up forever. Seen again after that, it is new again.
//                A project entry is kept forever, so its online toast still fires when its IDE opens again.
//   - The log keeps the newest `keep` (50) events, each with a rising seq the page asks after (?since=seq).
//   - Usage is never saved (it is fresh on every scan); the account's email and name are, to show who ran it last.
//
//   PURE: step(prev, live, now, { graceMs, keep, dropMs }) -> { state, events }
//   FILE: DETECT_FILE, readState(file), writeState(file, state)
//
// readState checks the file by hand, as a person may have edited it: a `seen` that is not a plain object is no
// state at all; an entry that is not an object, or whose lastSeen is not a number, is dropped; a seq that is not a
// number is 0.
import fs from 'node:fs'
import path from 'node:path'
import { DATA_ROOT } from './project-store.mjs'
import { writeAtomic } from './atomic-write.mjs'

export const DETECT_FILE = path.join(DATA_ROOT, 'detected.json')

export function step(prev, live, now, { graceMs = 30_000, keep = 50, dropMs = 30 * 86_400_000 } = {}) {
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
      // `?? null`, never undefined: JSON drops an undefined key, and the state must equal what the file gives back.
      account: o.account ? { email: o.account.email ?? null, name: o.account.name ?? null } : was?.account || null,
    }
  }
  for (const [key, s] of Object.entries(state.seen)) {
    if (liveKeys.has(key)) continue
    if (!s.online) {
      if (!s.projectId && now - s.lastSeen > dropMs) delete state.seen[key]
      continue
    }
    if (now - s.lastSeen < graceMs) continue
    state.seen[key] = { ...s, online: false }
    add('offline', key, s.name)
  }
  state.log = state.log.slice(-keep)
  return { state, events }
}

export function readState(file = DETECT_FILE) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'))
    const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v)
    if (!isObject(s) || s.v !== 1 || !isObject(s.seen) || !Array.isArray(s.log)) return null
    const seen = Object.fromEntries(Object.entries(s.seen).filter(([, e]) => isObject(e) && typeof e.lastSeen === 'number' && Number.isFinite(e.lastSeen)))
    return { ...s, seq: typeof s.seq === 'number' && Number.isFinite(s.seq) ? s.seq : 0, seen }
  } catch {
    return null
  }
}

export function writeState(file = DETECT_FILE, state) {
  writeAtomic(file, `${JSON.stringify(state, null, 2)}\n`)
}
