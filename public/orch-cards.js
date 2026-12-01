// Every orchestration running on this machine, side by side, at the top of the Agents page (the user, 2026-11-28:
// "the user can simultaneously see the orchestration and what claude account is running that orchestration").
// One card each: the name (hover or focus it for the usage card, project-usage.js), online or offline, the IDE, the
// Claude account, and its agents with a green dot while busy. This dashboard's own project is first and marked.
// A card for a project the dashboard knows offers Switch; one it does not know offers Add as project.
// The full diagram stays this project's: seeing another's is Switch (one project per server process).
// The running project's card stays This dashboard while its IDE is closed: an offline entry has no `current` flag, so
// the running project's id (the Project menu's last /api/projects read) marks it too, never a Switch to itself.
//
//   PURE: OrchCards.cardsHtml(list, currentId?) -> string ('' when the list is empty)
//   DOM:  OrchCards.create(el)   redraws on a `detected` event (detect-watch.js) only when the html changed, so a
//         poll every 10 s keeps keyboard focus, the screen reader place and the name the usage card anchors to;
//         a real change puts focus back on the same card button (by its key, project or folder)
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  function card(o, currentId) {
    const current = !!o.current || (!!o.projectId && o.projectId === currentId)
    // how long offline, short (3m, 2h, 5d) from Shell.ago (shell.js), the one relative-time helper (copy.test.mjs);
    // not in the first minute: offline · now reads like online now
    const since = o.online ? '' : window.Shell?.ago(o.lastSeen) || ''
    const state = o.online ? `<span class="oc-state on">online</span>` : `<span class="oc-state">offline${since && since !== 'now' ? ` · ${esc(since)}` : ''}</span>`
    const who = o.account ? `<span class="oc-who">${esc(o.account.name || o.account.email)}</span>` : ''
    const agents = (o.agents || []).map(a => `<li><span class="oc-dot ${a.status === 'busy' ? 'busy' : 'idle'}" aria-hidden="true"></span>${esc(a.name)}<span class="oc-sr"> ${a.status === 'busy' ? 'working' : 'idle'}</span></li>`).join('')
    const act = current ? '<span class="oc-tag">This dashboard</span>'
      : o.projectId ? `<button type="button" class="oc-act" data-oc-switch="${esc(o.projectId)}">Switch</button>`
      : `<button type="button" class="oc-act" data-oc-add="${esc(o.key)}">Add as project</button>`
    return `<article class="oc-card${o.online ? '' : ' offline'}${current ? ' current' : ''}" data-glow>
        <div class="oc-head"><button type="button" class="oc-name" data-usage-key="${esc(o.key)}">${esc(o.name)}</button>${act}</div>
        <div class="oc-meta">${state}${o.ide ? `<span>${esc(o.ide)}</span>` : ''}${who}</div>
        ${agents ? `<ul class="oc-agents">${agents}</ul>` : ''}
      </article>`
  }

  const cardsHtml = (list, currentId) => (list?.length ? list.map(o => card(o, currentId)).join('') : '')

  // the card buttons, each named by one data value that stays the same across polls
  const BUTTONS = '[data-usage-key], [data-oc-switch], [data-oc-add]'
  const NAMES = ['usageKey', 'ocSwitch', 'ocAdd']

  function create(el) {
    let list = window.DetectWatch?.last().orchestrations || []
    let painted = null // the html last written: an unchanged poll writes nothing
    const paint = () => {
      const html = cardsHtml(list, window.ProjectMenu?.data?.()?.current?.id)
      if (html === painted) return
      const had = document.activeElement
      const name = had && el.contains(had) ? NAMES.find(n => had.dataset?.[n] !== undefined) : undefined
      el.innerHTML = painted = html
      el.hidden = !list.length
      if (name) [...el.querySelectorAll(BUTTONS)].find(b => b.dataset[name] === had.dataset[name])?.focus()
    }
    document.addEventListener('detected', e => { list = e.detail?.orchestrations || []; paint() })
    el.addEventListener('click', e => {
      const add = e.target.closest('[data-oc-add]')
      if (add) return window.DetectAdd?.open(list.find(o => o.key === add.dataset.ocAdd))
      const sw = e.target.closest('[data-oc-switch]')
      if (!sw) return
      const id = sw.dataset.ocSwitch
      // the menu entry when it has one; else (not read yet, or added since) the card names it, as detect-add.js does
      const p = window.ProjectMenu?.data?.()?.projects?.find(x => x.id === id)
      window.ProjectMenu?.switchTo?.(p || { id, name: String(list.find(o => o.projectId === id)?.name || id) })
    })
    paint()
    return { paint }
  }

  window.OrchCards = { cardsHtml, create }
})()
