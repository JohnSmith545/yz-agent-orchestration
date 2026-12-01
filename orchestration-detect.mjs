// Live Claude Code sessions, grouped into orchestrations (the user, 2026-11-28: "detect open IDEs on other projects
// that are running claude agents"). One orchestration is one project folder with at least one live session.
//
// THE FOLDER of a session is, in order: the longest known project repo that holds its cwd, else the longest IDE
// workspace folder that holds it (so a worktree under .worktrees joins its window), else its own cwd. ⚠️ Known repos
// come FIRST: an IDE window on a parent folder (C:/Users/me) must never swallow Flinki below it, and a worktree
// inside Flinki that has its own IDE window is still Flinki, not a new project to add. A session with no cwd is
// skipped, and an empty IDE folder holds nothing.
// THE TEMP FOLDER (os.tmpdir(), or tempDir in the tests) never makes an orchestration: the dashboard runs its own
// headless claude -p in a fresh folder there (script.mjs, script-gen-*), and those are not other projects. Both
// sides go through folderKey, so case and slashes do not matter.
// THE PROJECT is the one whose repo is that folder. Only a project with NO repo set falls back to sessionCwdMatch
// (the folder ends with it): a project with a repo never does, so a copy at D:/backup/flinki-v2 is not Flinki.
// THE NAME is the project's name, else the last part of the folder as written on disk, capitalised (prettyName in
// project-store.mjs), so C:/Work/OdysseyApp stays OdysseyApp. The folder as written on disk is the IDE spelling,
// else the project repo, else the shortest session cwd.
// THE IDE is the window open on that very folder, else the first window whose folder holds one of its sessions.
// THE ACCOUNT is the one of the Claude folder most of its busy sessions run under (ties: most sessions).
//
//   PURE: folderKey(p), group({ sessions, locks, projects, currentId, accounts, tempDir? }) -> Orchestration[]
import os from 'node:os'
import { prettyName } from './project-store.mjs'

export const folderKey = p => String(p ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
const holds = (folder, cwd) => cwd === folder || cwd.startsWith(`${folder}/`)
const longest = (cwd, folders) => folders.filter(f => holds(f, cwd)).sort((a, b) => b.length - a.length)[0] || null

export function group({ sessions, locks, projects, currentId, accounts, tempDir = os.tmpdir() }) {
  const temp = folderKey(tempDir) // empty (a root folder) skips nothing: an empty key would hold every path
  const lockFolders = new Map() // folder key -> IDE name
  const lockRaw = new Map() // folder key -> the folder as the IDE spells it (Add as project uses it as the repo)
  for (const l of locks) for (const f of l.folders) {
    const k = folderKey(f)
    if (!k) continue // an empty key would hold every path that starts with a slash
    lockFolders.set(k, l.ideName)
    lockRaw.set(k, f)
  }
  const hasRepo = p => !!folderKey(p.repo)
  const repoOf = new Map(projects.filter(hasRepo).map(p => [folderKey(p.repo), p]))
  const byFolder = new Map()
  for (const s of sessions) {
    const cwd = folderKey(s.cwd)
    if (!cwd || (temp && holds(temp, cwd))) continue
    const key = longest(cwd, [...repoOf.keys()]) || longest(cwd, [...lockFolders.keys()]) || cwd
    if (!byFolder.has(key)) byFolder.set(key, [])
    byFolder.get(key).push(s)
  }
  const out = []
  for (const [key, list] of byFolder) {
    // the key is a repo key only when it came from that repo: a repo that holds a cwd always wins the first step
    const repoProject = repoOf.get(key) || null
    const project = repoProject
      || projects.find(p => !hasRepo(p) && p.sessionCwdMatch && key.endsWith(`/${folderKey(p.sessionCwdMatch)}`))
      || null
    const tally = new Map()
    for (const s of list) {
      const t = tally.get(s.claudeDir) || { busy: 0, all: 0 }
      t.busy += s.status === 'busy' ? 1 : 0
      t.all += 1
      tally.set(s.claudeDir, t)
    }
    const dir = [...tally.entries()].sort((a, b) => b[1].busy - a[1].busy || b[1].all - a[1].all)[0][0]
    const acc = accounts.get(dir) || { account: null, usage: null }
    const cwds = list.map(s => folderKey(s.cwd))
    const ide = lockFolders.has(key)
      ? lockFolders.get(key)
      : ([...lockFolders].find(([f]) => cwds.some(c => holds(f, c)))?.[1] ?? null)
    const folder = lockRaw.get(key) || repoProject?.repo || list.map(s => s.cwd).sort((a, b) => a.length - b.length)[0]
    out.push({
      key,
      name: project?.name || prettyName(folder),
      folder,
      projectId: project?.id || null,
      current: !!project && project.id === currentId,
      ide,
      agents: list.map(s => ({ name: s.name || `pid ${s.pid}`, status: s.status })).sort((a, b) => a.name.localeCompare(b.name)),
      busy: list.filter(s => s.status === 'busy').length,
      account: acc.account,
      usage: acc.usage,
    })
  }
  return out.sort((a, b) => b.current - a.current || a.name.localeCompare(b.name))
}
