// Orchestration detection, the toasts (the user, 2026-11-28: notify "New agent orchestration detected"; when the
// IDE closes it goes offline, and when it opens again it "says that that agent orchestration is online").
// Polls GET /api/detected every 10 s with ?since=<the last event this browser showed>, so each event is shown once
// per browser, and a browser opening the page for the first time starts from now (no replay of old toasts).
// After each poll it sends a `detected` event on the document ({ orchestrations, seq }) that orch-cards.js and
// project-usage.js draw from, so there is ONE poll.
//
// THE ADD AS PROJECT BUTTON is plain data, { label, kind: 'event', name: 'detect-add', key }, never a function:
// notify.js keeps an action only when it knows its kind, and saves a JSON copy of it in the alerts history, which
// replays it after a reload. Its click comes back here as a `notify:action` event, and the key is looked up in the
// latest poll then: an orchestration that is gone or is already a project opens nothing.
//
// ⚠️ A BACKLOG IS NOT A TOAST STORM: a browser back after a long gap can get up to 50 events at once, and the
// alerts history also keeps 50, so toasting them all would push out real Waiting on you alerts and their Answer
// buttons. Only events from the last 10 minutes get a toast, and per orchestration only the newest one; the
// remembered seq still moves past all of them.
//
//   PURE: DetectWatch.messages(events) -> [{ seq, key, title, body, html, add }]
//         DetectWatch.recent(events, now?) -> the events worth a toast, oldest first
//         DetectWatch.addAction(message, orchestrations) -> the button's plain data, or undefined
//   DOM:  DetectWatch.last() -> the last { orchestrations, seq } read
(() => {
  const POLL_MS = 10_000
  const TIMEOUT_MS = 8_000 // under POLL_MS, so a request that never answers gives way before the next tick
  const RECENT_MS = 10 * 60_000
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

  /** From the last 10 minutes (an event with no readable time is never a toast), and only the newest per key. */
  function recent(events, now = Date.now()) {
    const newest = new Map()
    for (const e of events || []) {
      if (!(now - Date.parse(e?.at) <= RECENT_MS)) continue
      if (!newest.has(e.key) || e.seq > newest.get(e.key).seq) newest.set(e.key, e)
    }
    return [...newest.values()].sort((a, b) => a.seq - b.seq)
  }

  /** The orchestration an Add as project click acts on: still listed and not a project yet, else null. */
  const addable = (key, list) => (list || []).find(o => o?.key === key && !o.projectId) || null
  const addAction = (m, list) => (m?.add && addable(m.key, list) ? { label: 'Add as project', kind: 'event', name: 'detect-add', key: m.key } : undefined)

  let latest = { orchestrations: [], seq: 0 }
  window.DetectWatch = { messages, recent, addAction, last: () => latest }
  if (!window.document?.addEventListener) return

  const openAdd = key => {
    const orch = addable(key, latest.orchestrations)
    if (orch) window.DetectAdd?.open(orch)
  }
  document.addEventListener('notify:action', e => {
    if (e.detail?.name === 'detect-add') openAdd(e.detail.key)
  })

  // Storage first, so every tab of this browser shares one seq. The page keeps its own copy too: with storage
  // blocked (or empty after the user cleared it) every poll would otherwise look like a first visit and show nothing.
  // ⚠️ When the last write failed (storage full, or read only) the page copy wins: storage that still READS would
  // give back the stale seq of an older write, and the events since then would toast again on every poll.
  let kept = null
  let wroteLast = true
  const remembered = () => {
    if (!wroteLast) return kept
    try {
      const v = Number.parseInt(localStorage.getItem(KEY), 10)
      if (Number.isInteger(v)) return v
    } catch { /* blocked: the page copy below */ }
    return kept
  }
  const remember = seq => {
    kept = seq
    try {
      localStorage.setItem(KEY, String(seq))
      wroteLast = true
    } catch {
      wroteLast = false // kept for this page only
    }
  }

  // A poll still waiting on the server makes the next tick skip, so two never overlap (and never toast twice).
  // ⚠️ The flag clears in a finally and the fetch is aborted after TIMEOUT_MS, so ONE request that never answers
  // cannot stop detection for the rest of the session.
  let polling = false
  async function poll() {
    if (polling) return
    polling = true
    try {
      await pollOnce()
    } finally {
      polling = false
    }
  }
  async function pollOnce() {
    const since = remembered()
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS)
    let j
    try {
      const r = await fetch(since === null ? '/api/detected' : `/api/detected?since=${since}`, { signal: ctl.signal })
      if (!r.ok) return
      j = await r.json()
    } catch {
      return // offline, a bad answer, or the timeout: the next tick tries again
    } finally {
      clearTimeout(timer)
      ctl.abort() // answered or not, nothing stays attached to this request
    }
    latest = { orchestrations: j.orchestrations || [], seq: j.seq || 0 }
    document.dispatchEvent(new CustomEvent('detected', { detail: latest }))
    for (const m of messages(recent(j.events))) {
      // no button until detect-add.js is on the page: a button that opens nothing is worse than none
      const action = window.DetectAdd ? addAction(m, latest.orchestrations) : undefined
      window.Notifier?.toast(m.html, { kind: 'agent', action, sticky: m.add })
      window.Notifier?.desktop(m.title, m.body, action ? () => openAdd(m.key) : null)
    }
    remember(latest.seq)
  }

  poll()
  setInterval(poll, POLL_MS)
})()
