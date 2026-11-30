// The selected ticket as a stepper, in the Agents page panel under its head (the user, 2026-11-28, from a reference
// card: a header with an icon tile and the name, then each step with a filled check when done, a spinner while it runs
// and a dashed circle while it waits). The steps are the ticket's progress, the same list the diagram lights its path
// from (flow-route.mjs routeProgress), so the stepper and the diagram always agree. A step that has stopped (blocked or
// failed) gets a still ring in the warn or bad colour instead of the spinner: it is not in progress.
//
//   PURE:  FlowStepper.steps(ticket) -> [{ name, state, status, note }]   html(ticket) -> string ('' with no ticket)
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
    return list.map(p => ({ name: p.label || p.node, state: p.state, status: p.state === 'current' && p.status ? String(p.status) : '', note: noteOf(p) }))
  }

  // the statuses a current step stands still at (pipeline.mjs stageOf); waiting, reviewing, testing and the rest turn
  const STOPPED = new Set(['blocked', 'failed'])
  const stopped = s => s.state === 'current' && STOPPED.has(s.status)
  // the ticket statuses its head line names: an open or blocked one shows it on its current step instead
  const ENDED = new Set(['done', 'dropped'])
  // ⚠️ Only when no step is current. Real data (2026-11-30) had a flow done while its Security step was still current,
  // and the head read build · Security · done: two states at once. The steps win; the ended word waits for them.

  // role img: a label on a bare span or svg is not read out (the Evaluation page icons do the same, eval-need.js)
  const DONE = '<span class="fs-done" role="img" aria-label="done"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>'
  const SPIN = '<svg class="fs-spin" viewBox="0 0 20 20" role="img" aria-label="in progress"><circle cx="10" cy="10" r="8.2"/><path d="M10 1.8a8.2 8.2 0 0 1 8.2 8.2"/></svg>'
  const WAIT = '<svg class="fs-wait" viewBox="0 0 20 20" role="img" aria-label="not started"><circle cx="10" cy="10" r="8.2"/></svg>'
  // skipped says nothing: the note beside it says skipped, and it would be read twice
  const SKIP = '<svg class="fs-wait fs-skip" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.2"/></svg>'
  const STOP = status => `<svg class="fs-stop fs-${esc(status)}" viewBox="0 0 20 20" role="img" aria-label="${esc(status)}"><circle cx="10" cy="10" r="8.2"/></svg>`
  const MARK = { done: DONE, current: SPIN, upcoming: WAIT, skipped: SKIP }
  const FLOW_ICON = '<path d="M6 4v11"/><path d="M8.5 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"/><path d="M20.5 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"/><path d="M18 8.5c0 4.5-6 4-10.5 8"/>'

  function html(ticket) {
    const list = steps(ticket)
    if (!list.length) return ''
    // build or ask: /api/pipeline gives it as route.type (pipeline-routes.mjs spreads withRoute), not on the ticket
    const now = list.find(s => s.state === 'current')?.name
    const sub = [ticket.type || ticket.route?.type, now, !now && ENDED.has(ticket.status) ? ticket.status : ''].filter(Boolean).join(' · ')
    const rows = list.map((s, i) => {
      const line = i < list.length - 1 ? '<span class="fs-line" aria-hidden="true"></span>' : ''
      const current = s.state === 'current' ? ' aria-current="step"' : ''
      // a stopped step: its ring says blocked or failed, so the same word in the note is not read again
      const mark = stopped(s) ? STOP(s.status) : MARK[s.state] || WAIT
      const note = `<span class="fs-note"${stopped(s) ? ' aria-hidden="true"' : ''}>${esc(s.note)}</span>`
      return `<li class="fs-step s-${esc(s.state)}"${current}>${line}${mark}<span class="fs-name">${esc(s.name)}</span>${note}</li>`
    }).join('')
    return `<div class="fs-box" role="group" aria-label="Selected ticket">
        <div class="fs-head"><span class="fs-tile" aria-hidden="true"><svg viewBox="0 0 24 24">${FLOW_ICON}</svg></span>
          <span class="fs-words"><b>${esc(ticket.title || ticket.id)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span></div>
        <ol class="fs-steps" role="list">${rows}</ol>
      </div>`
  }

  function paint(panelEl, ticket) {
    if (!panelEl) return
    const old = panelEl.querySelector(':scope > .fs-box')
    const next = html(ticket)
    if (!next) return void old?.remove()
    // the same stepper as last time: leave it, so the spinner keeps turning and a screen reader keeps its place
    if (old && old.fsHtml === next) return
    const holder = document.createElement('div')
    holder.innerHTML = next
    const box = holder.firstElementChild
    box.fsHtml = next
    if (old) return void old.replaceWith(box) // in place, so it keeps its spot under the head
    const head = panelEl.querySelector(':scope > .pl-panel-head')
    if (head) head.after(box)
    else panelEl.prepend(box)
  }

  window.FlowStepper = { steps, html, paint }
})()
