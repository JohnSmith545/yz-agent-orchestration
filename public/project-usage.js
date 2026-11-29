// The usage card (the user, 2026-11-28: "upon hovering on that project name it should also show their usage session
// and weekly"). Hovering or focusing any element with data-usage-key (an orchestration card name, orch-cards.js) or
// data-usage-project (a project name in the rail's Project menu, project-menu.js) shows a small card: the Claude
// account, Session (the 5 hour limit) and Weekly use with when each resets, and how long ago Claude Code read them.
// Figures come from the last detection poll (detect-watch.js); nothing is fetched on hover.
// Keyboard: it shows on focus and hides on blur and on Escape. It is a tooltip (role=tooltip, aria-describedby).
// Desktop only: phone.html never loads it.
//
// The read time is Shell.ago (shell.js), the one short form for a past time (copy.test.mjs). A reset is in the
// future, which Shell.ago does not do, so `span` says it in words (resets in 2 h 30 min). A figure read before its
// reset time came round is stale: the card says it has reset since, never resets in 0 min.
//
// ⚠️ THE NAME CAN BE REPLACED UNDER AN OPEN CARD: orch-cards.js rewrites its row when any card changes (an offline
// card's time does, about once a minute), so the element the card hangs under leaves the page. On every `detected`
// event the card looks its name up again by the same data value, once every listener has run (orch-cards.js
// listens after this file loads and repaints inside its listener): found, it shows the new figures under it;
// gone, or no longer on screen (a closed menu), the card goes.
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
    const at = Date.parse(lim.resetsAt)
    const reset = Number.isNaN(at) ? '' : `<span class="pu-reset">${at > now ? `resets in ${span(at - now)}` : 'reset since it was read'}</span>`
    const pct = Math.min(100, Math.max(0, Number(lim.pct) || 0))
    return `<div class="pu-row"><span>${label}</span><span class="pu-pct">${esc(lim.pct)}%</span>${reset}` +
      `<span class="pu-bar" aria-hidden="true"><span style="width:${pct}%"></span></span></div>`
  }

  function cardHtml(o, now = Date.now()) {
    const a = o.account
    const who = a
      ? `<div class="pu-who"><b>${esc(a.name || a.email)}</b>${a.email && a.name ? `<span>${esc(a.email)}</span>` : ''}${a.org ? `<span>${esc(a.org)}</span>` : ''}</div>`
      : '<div class="pu-who"><b>No Claude account found</b></div>'
    const u = o.usage
    const read = u && window.Shell?.ago(u.fetchedAt, now)
    const body = u
      ? `${row('Session', u.session, now)}${row('Weekly', u.week, now)}${read ? `<div class="pu-read">read ${esc(read)}</div>` : ''}`
      : '<div class="pu-read">No usage read yet for this account. Claude Code reads it while a session runs.</div>'
    return `<div class="pu-card" role="tooltip" id="puCard"><div class="pu-title">${esc(o.name)}${o.online === false ? ' · offline' : ''}</div>${who}${body}</div>`
  }

  const find = (list, { key, project }) => (list || []).find(o => (key && o.key === key) || (project && o.projectId === project)) || null

  window.ProjectUsage = { cardHtml, find }
  if (!window.document?.addEventListener) return

  const NAMES = '[data-usage-key], [data-usage-project]'
  let shown = null // { el, card, attr, value }: the card on screen, the name it hangs under and that name's data value
  const hide = () => {
    shown?.card.remove()
    shown?.el.removeAttribute('aria-describedby')
    shown = null
  }
  /** The card for `el` from `list`, under it (above it when there is no room below); nothing found or `el` off screen: no card. */
  function show(el, list = window.DetectWatch?.last().orchestrations) {
    const attr = el.dataset.usageKey !== undefined ? 'usageKey' : 'usageProject'
    const o = find(list, { key: el.dataset.usageKey, project: el.dataset.usageProject })
    const r = el.getBoundingClientRect()
    hide()
    if (!o || (!r.width && !r.height)) return
    const holder = document.createElement('div')
    holder.innerHTML = cardHtml(o)
    const card = holder.firstElementChild
    document.body.append(card)
    const w = card.offsetWidth
    const h = card.offsetHeight
    card.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`
    card.style.top = `${r.bottom + 6 + h + 8 > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`
    el.setAttribute('aria-describedby', 'puCard')
    shown = { el, card, attr, value: el.dataset[attr] }
  }
  /** After a poll: the same name (or the one that replaced it) shows the new figures; no such name, no card. */
  function reanchor(list) {
    if (!shown) return
    const { el, attr, value } = shown
    const at = el.isConnected && el.dataset[attr] === value ? el : [...document.querySelectorAll(NAMES)].find(n => n.dataset[attr] === value)
    if (at) show(at, list)
    else hide()
  }

  const target = e => e.target.closest?.(NAMES)
  document.addEventListener('pointerover', e => { const el = target(e); if (el && el !== shown?.el) show(el) })
  document.addEventListener('pointerout', e => { if (shown && target(e) === shown.el && !shown.el.contains(e.relatedTarget)) hide() })
  document.addEventListener('focusin', e => { const el = target(e); if (el) show(el) })
  document.addEventListener('focusout', e => { if (shown && target(e) === shown.el) hide() })
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && shown) hide() })
  // a microtask: it runs once this dispatch is over, after every later `detected` listener has repainted
  document.addEventListener('detected', e => { if (shown) Promise.resolve().then(() => reanchor(e.detail?.orchestrations)) })
})()
