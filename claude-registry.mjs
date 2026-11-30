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
// is checked with alive(pid) and dropped when the process is gone. A pid of 0 or below is dropped first: process.kill
// with 0 or a negative pid signals a whole process group (this one, for 0), so it would always look alive.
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
      if (!s || !Number.isInteger(s.pid) || s.pid <= 0 || typeof s.cwd !== 'string' || !alive(s.pid)) continue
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
      if (!lock || !Number.isInteger(lock.pid) || lock.pid <= 0 || !Array.isArray(lock.folders) || !alive(lock.pid)) continue
      out.push({ pid: lock.pid, ideName: String(lock.ideName ?? 'IDE'), folders: lock.folders.filter(x => typeof x === 'string') })
    }
  }
  return out
}
