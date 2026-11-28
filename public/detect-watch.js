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
//   PURE: DetectWatch.messages(events) -> [{ seq, key, title, body, html, add }]
//         DetectWatch.addAction(message, orchestrations) -> the button's plain data, or undefined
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

  /** The orchestration an Add as project click acts on: still listed and not a project yet, else null. */
  const addable = (key, list) => (list || []).find(o => o?.key === key && !o.projectId) || null
  const addAction = (m, list) => (m?.add && addable(m.key, list) ? { label: 'Add as project', kind: 'event', name: 'detect-add', key: m.key } : undefined)

  let latest = { orchestrations: [], seq: 0 }
  window.DetectWatch = { messages, addAction, last: () => latest }
  if (!window.document?.addEventListener) return

  const openAdd = key => {
    const orch = addable(key, latest.orchestrations)
    if (orch) window.DetectAdd?.open(orch)
  }
  document.addEventListener('notify:action', e => {
    if (e.detail?.name === 'detect-add') openAdd(e.detail.key)
  })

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
