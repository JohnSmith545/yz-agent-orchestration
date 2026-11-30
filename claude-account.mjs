// Which Claude account runs an orchestration, and how much of its session (5 hour) and weekly limit it has used
// (the user, 2026-11-28: "what claude account is running that orchestration ... upon hovering on that project name
// it should also show their usage session and weekly"). Claude Code keeps both in its account file, so the dashboard
// only reads. ⚠️ Claude Code refreshes the cached usage only now and then, not on every turn, so the figures can be
// hours old: fetchedAt says when, and the card says they may be out of date past 5 hours (running /usage in Claude
// Code refreshes them). The files it reads:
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
// epoch seconds, epoch ms or a date string -> ISO. A time outside the Date range is null: toISOString would throw
// on it, and a strange value in the file must never crash the round
const iso = v => {
  const d = typeof v === 'number' && Number.isFinite(v) ? new Date(v < 1e12 ? v * 1000 : v) : typeof v === 'string' ? new Date(v) : null
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null
}
// a limit with no figure (null or an empty string, which Number() reads as 0) is left out, never shown as 0 percent
const limit = u => {
  const n = typeof u?.utilization === 'string' && u.utilization.trim() ? Number(u.utilization) : u?.utilization
  return typeof n === 'number' && Number.isFinite(n) ? { pct: Math.round(n), resetsAt: iso(u.resets_at) } : null
}

export function accountFile(claudeDir, home = os.homedir()) {
  const dflt = path.resolve(home, '.claude')
  return path.resolve(claudeDir) === dflt ? path.join(home, '.claude.json') : path.join(claudeDir, '.claude.json')
}

export async function accountFor(claudeDir, { home = os.homedir(), fsp = fsPromises } = {}) {
  let raw
  try {
    raw = JSON.parse(await fsp.readFile(accountFile(claudeDir, home), 'utf8'))
  } catch {
    // stays silent: a JSON.parse message quotes the file text, which can hold keys. Missing or mid-write: skipped this round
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
