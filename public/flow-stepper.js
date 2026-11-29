// The selected ticket as a stepper, at the top of the Agents page panel (the user, 2026-11-28, from a reference card:
// a header with an icon tile and the name, then each step with a filled check when done, a spinner while it runs and
// a dashed circle while it waits). The steps are the ticket's progress, the same list the diagram lights its path
// from (flow-route.mjs routeProgress), so the stepper and the diagram always agree.
//
//   PURE:  FlowStepper.steps(ticket) -> [{ name, state, note }]   html(ticket) -> string ('' with no ticket)
//   DOM:   FlowStepper.paint(panelEl, ticket)   puts the stepper right under the panel head (its switch and close
//          button stay on top, as in the design) and above the list, or removes it; first when there is no head
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  function noteOf(p) {
    if (p.state === 'skipped') return 'skipped'
    if (p.state === 'current') return p.status ? String(p.status) : 'now'
    if (p.state === 'done' && (p.role === 'qa' || p.role === 'security')) return 'passed'
    if (p.state === 'done' && p.visits > 1) return `${p.visits} rounds`
    return ''
  }

  function steps(ticket) {
    const list = Array.isArray(ticket?.progress) ? ticket.progress : []
    return list.map(p => ({ name: p.label || p.node, state: p.state, note: noteOf(p) }))
  }

  // role img: a label on a bare span or svg is not read out (the Evaluation page icons do the same, eval-need.js)
  const DONE = '<span class="fs-done" role="img" aria-label="done"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>'
  const SPIN = '<svg class="fs-spin" viewBox="0 0 20 20" role="img" aria-label="in progress"><circle cx="10" cy="10" r="8.2"/><path d="M10 1.8a8.2 8.2 0 0 1 8.2 8.2"/></svg>'
  const WAIT = '<svg class="fs-wait" viewBox="0 0 20 20" role="img" aria-label="not started"><circle cx="10" cy="10" r="8.2"/></svg>'
  const SKIP = '<svg class="fs-wait fs-skip" viewBox="0 0 20 20" role="img" aria-label="skipped"><circle cx="10" cy="10" r="8.2"/></svg>'
  const MARK = { done: DONE, current: SPIN, upcoming: WAIT, skipped: SKIP }
  const FLOW_ICON = '<path d="M6 4v11"/><path d="M8.5 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"/><path d="M20.5 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"/><path d="M18 8.5c0 4.5-6 4-10.5 8"/>'

  function html(ticket) {
    const list = steps(ticket)
    if (!list.length) return ''
    // build or ask: /api/pipeline gives it as route.type (pipeline-routes.mjs spreads withRoute), not on the ticket
    const sub = [ticket.type || ticket.route?.type, list.find(s => s.state === 'current')?.name].filter(Boolean).join(' · ')
    const rows = list.map((s, i) => `<li class="fs-step s-${esc(s.state)}">${i < list.length - 1 ? '<span class="fs-line" aria-hidden="true"></span>' : ''}${MARK[s.state] || WAIT}<span class="fs-name">${esc(s.name)}</span><span class="fs-note">${esc(s.note)}</span></li>`).join('')
    return `<div class="fs-box" role="group" aria-label="Selected ticket">
        <div class="fs-head"><span class="fs-tile" aria-hidden="true"><svg viewBox="0 0 24 24">${FLOW_ICON}</svg></span>
          <span class="fs-words"><b>${esc(ticket.title || ticket.id)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></div>
        <ol class="fs-steps">${rows}</ol>
      </div>`
  }

  function paint(panelEl, ticket) {
    if (!panelEl) return
    const old = panelEl.querySelector(':scope > .fs-box')
    const next = html(ticket)
    if (!next) return void old?.remove()
    const holder = document.createElement('div')
    holder.innerHTML = next
    const box = holder.firstElementChild
    if (old) return void old.replaceWith(box) // in place, so it keeps its spot under the head
    const head = panelEl.querySelector(':scope > .pl-panel-head')
    if (head) head.after(box)
    else panelEl.prepend(box)
  }

  window.FlowStepper = { steps, html, paint }
})()
