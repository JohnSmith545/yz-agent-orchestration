// The usage card (the user, 2026-11-28: "upon hovering on that project name it should also show their usage session
// and weekly"). Hovering any element with data-usage-key (an orchestration card name, orch-cards.js) or
// data-usage-project (a project name in the rail's Project menu, project-menu.js) shows a small card: the Claude
// account, Session (the 5 hour limit) and Weekly use with when each resets, and how long ago Claude Code read them.
// Figures come from the last detection poll (detect-watch.js); nothing is fetched on hover.
// Desktop only: phone.html never loads it.
//
// ═══ KEYBOARD ═══ Keyboard focus (:focus-visible, never a click) on an orchestration card name, or on the rail
// Project button (its name is a span INSIDE the button, so focus looks inside it), shows the card; blur and Escape
// hide it. The rows of the open Project menu are hover only, on purpose: a card under a focused row would cover the
// rows below while arrowing through the menu.
// Escape is heard in the capture phase, because the Project menu stops it from bubbling when it closes.
// It is a tooltip (role=tooltip): aria-describedby goes on the focused button, or on the hovered name. A card focus
// opened stays when the pointer passes over and leaves, as long as its button keeps focus.
//
// The read time is Shell.ago (shell.js), the one short form for a past time (copy.test.mjs). A reset is in the
// future, which Shell.ago does not do, so `span` says it in words (resets in 2 h 30 min). A figure read before its
// reset time came round is stale: the card says it has reset since, never resets in 0 min.
// ⚠️ THE FIGURES CAN BE HOURS OLD: they are Claude Code's own cache, which it refreshes only now and then. Read more
// than 5 hours ago, the card says they may be out of date and that /usage in Claude Code refreshes them.
// An offline orchestration has no figures on purpose (the server drops them): the card says they show while its IDE
// is open, never that none was read.
//
// ═══ MODALS ═══ While a dialog with aria-modal="true" is open (on screen) and does not hold the name, such as the
// Switching to screen, no card is shown, and an open one goes when focus moves into the dialog or on the next poll.
//
// ⚠️ THE NAME CAN BE REPLACED UNDER AN OPEN CARD: orch-cards.js rewrites its row when any card changes (an offline
// card's time does, about once a minute), so the element the card hangs under leaves the page. On every `detected`
// event, once every listener has run (orch-cards.js listens after this file loads and repaints inside its listener),
// the card finds its name again by the same data value: the name under the pointer for a card the pointer opened,
// the name focus stands for for one focus opened. Same value: the new figures, under that name. Otherwise (the name
// is gone, off screen, or the poll moved it away from the pointer) the card goes: it never hangs under a name the
// pointer never entered, where no pointerout would ever close it.
// WHY elementFromPoint AND NOT :hover: a browser sets :hover on an element put under a resting pointer only at its
// next hover update, after this task. Right after orch-cards.js repaints, the new name never matches :hover yet, so
// the card would close on every repaint. elementFromPoint at the last pointer position hit-tests the layout as it
// is now (the card itself has pointer-events: none, so it is never the hit).
//
//   PURE: ProjectUsage.cardHtml(orch, now) -> string, ProjectUsage.find(list, { key, project }) -> orch | null
(() => {
  const STALE_MS = 5 * 3600_000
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
    const stale = u && now - Date.parse(u.fetchedAt) > STALE_MS // NaN (no read time) is never stale
      ? '<div class="pu-read">These figures are over 5 hours old, so they may be out of date. Run /usage in Claude Code to refresh.</div>'
      : ''
    const body = u
      ? `${row('Session', u.session, now)}${row('Weekly', u.week, now)}${read ? `<div class="pu-read">read ${esc(read)}</div>` : ''}${stale}`
      : o.online === false
        ? '<div class="pu-read">Usage shows while its IDE is open.</div>'
        : '<div class="pu-read">No usage read yet for this account. Claude Code reads it while a session runs.</div>'
    return `<div class="pu-card" role="tooltip" id="puCard"><div class="pu-title">${esc(o.name)}${o.online === false ? ' · offline' : ''}</div>${who}${body}</div>`
  }

  const find = (list, { key, project }) => (list || []).find(o => (key && o.key === key) || (project && o.projectId === project)) || null

  window.ProjectUsage = { cardHtml, find }
  if (!window.document?.addEventListener) return

  const NAMES = '[data-usage-key], [data-usage-project]'
  /** The name a pointer is on: the element itself or one around it. */
  const pointedName = n => n?.closest?.(NAMES) || null
  /**
   * The name a focused element stands for: itself or one around it (an orchestration card name), else for a button
   * the name inside it (the rail Project button). Never for a row of a menu: those are hover only (see KEYBOARD).
   */
  const focusedName = n => pointedName(n) || (n?.matches?.('button') && !n.closest('[role="menu"]') ? n.querySelector(NAMES) : null)

  // the card on screen: the name it hangs under (anchor), the element aria-describedby is on (owner), what opened it
  // (via: hover or focus) and the data value of that name
  let shown = null
  // where the pointer last was: on a poll, a card the pointer opened stays only while the pointer is over its name
  let px = null
  let py = null
  const hide = () => {
    shown?.card.remove()
    shown?.owner.removeAttribute('aria-describedby')
    shown = null
  }
  /**
   * An open modal that does not hold `anchor` (see MODALS). Only one on screen counts: several dialogs stay on the
   * page while closed (hidden, so their box is empty), and those must not block the card for good.
   */
  const underModal = anchor => [...document.querySelectorAll('[aria-modal="true"]')].some(m => {
    const b = m.getBoundingClientRect()
    return (b.width || b.height) && !m.contains(anchor)
  })
  /**
   * The card for `anchor` from `list`, under it (above it when there is no room below), described to `owner`;
   * nothing found, `anchor` off screen or under an open modal: no card.
   */
  function show(anchor, owner, via, list = window.DetectWatch?.last().orchestrations) {
    const attr = anchor.dataset.usageKey !== undefined ? 'usageKey' : 'usageProject'
    const o = find(list, { key: anchor.dataset.usageKey, project: anchor.dataset.usageProject })
    const r = anchor.getBoundingClientRect()
    hide()
    if (!o || (!r.width && !r.height) || underModal(anchor)) return
    const holder = document.createElement('div')
    holder.innerHTML = cardHtml(o)
    const card = holder.firstElementChild
    document.body.append(card)
    const w = card.offsetWidth
    const h = card.offsetHeight
    card.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`
    card.style.top = `${r.bottom + 6 + h + 8 > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`
    owner.setAttribute('aria-describedby', 'puCard')
    shown = { anchor, owner, via, card, attr, value: anchor.dataset[attr] }
  }
  /** After a poll: the name under the pointer, or the one focus stands for, still with the same value: the new figures. */
  function reanchor(list) {
    if (!shown) return
    const { attr, value, via } = shown
    const owner = via === 'focus' ? document.activeElement : null
    const at = via === 'focus' ? focusedName(owner) : px === null ? null : pointedName(document.elementFromPoint(px, py))
    if (at && at.dataset[attr] === value) show(at, owner || at, via, list)
    else hide()
  }

  document.addEventListener('pointermove', e => { px = e.clientX; py = e.clientY }, { passive: true })
  document.addEventListener('pointerover', e => {
    px = e.clientX
    py = e.clientY
    const at = pointedName(e.target)
    if (at && at !== shown?.anchor) show(at, at, 'hover')
  })
  document.addEventListener('pointerout', e => {
    if (!shown || pointedName(e.target) !== shown.anchor || shown.anchor.contains(e.relatedTarget)) return
    if (shown.via === 'focus' && document.activeElement === shown.owner) return // focus opened it and still holds it
    hide()
  })
  // keyboard focus only (:focus-visible, which focus put back by script after a key press also matches): a click
  // focuses the button too, and a card it opened would stay after the pointer left, under the rail name once the
  // menu closes, or over the Switching to screen until the page reloads
  document.addEventListener('focusin', e => {
    if (shown && underModal(shown.anchor)) hide() // a dialog opened and took focus, by key or by script (see MODALS)
    if (!e.target.matches?.(':focus-visible')) return
    const at = focusedName(e.target)
    if (at) show(at, e.target, 'focus')
  })
  // by the owner, the focused element whose name focusedName found (inside it, for the rail Project button): the
  // Project menu redraws the inside of that button (paintButton) while it keeps focus, so its name can be a new span
  document.addEventListener('focusout', e => { if (shown?.via === 'focus' && e.target === shown.owner) hide() })
  // capture: the open Project menu stops Escape from bubbling when it closes it, and the card must still hear it
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && shown) hide() }, true)
  // a microtask: it runs once this dispatch is over, after every later `detected` listener has repainted
  document.addEventListener('detected', e => { if (shown) Promise.resolve().then(() => reanchor(e.detail?.orchestrations)) })
})()
