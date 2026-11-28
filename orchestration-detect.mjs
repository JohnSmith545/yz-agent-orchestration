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
