// Every orchestration running on this machine, side by side, at the top of the Agents page (the user, 2026-11-28:
// "the user can simultaneously see the orchestration and what claude account is running that orchestration").
// One card each: the name (hover or focus it for the usage card, project-usage.js), online or offline, the IDE, the
// Claude account, and its agents with a green dot while busy. This dashboard's own project is first and marked.
// A card for a project the dashboard knows offers Switch; one it does not know offers Add as project.
// The full diagram stays this project's: seeing another's is Switch (one project per server process).
//
//   PURE: OrchCards.cardsHtml(list) -> string ('' when the list is empty)
//   DOM:  OrchCards.create(el)   redraws on every `detected` event (detect-watch.js)
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  function card(o) {
    // how long offline, short (3m, 2h, 5d) from Shell.ago (shell.js), the one relative-time helper (copy.test.mjs)
    const since = o.online ? '' : window.Shell?.ago(o.lastSeen) || ''
    const state = o.online ? `<span class="oc-state on">online</span>` : `<span class="oc-state">offline${since ? ` · ${esc(since)}` : ''}</span>`
    const who = o.account ? `<span class="oc-who">${esc(o.account.name || o.account.email)}</span>` : ''
    const agents = (o.agents || []).map(a => `<li><span class="oc-dot ${a.status === 'busy' ? 'busy' : 'idle'}" aria-hidden="true"></span>${esc(a.name)}<span class="oc-sr"> ${a.status === 'busy' ? 'working' : 'idle'}</span></li>`).join('')
    const act = o.current ? '<span class="oc-tag">This dashboard</span>'
      : o.projectId ? `<button type="button" class="oc-act" data-oc-switch="${esc(o.projectId)}">Switch</button>`
      : `<button type="button" class="oc-act" data-oc-add="${esc(o.key)}">Add as project</button>`
    return `<article class="oc-card${o.online ? '' : ' offline'}${o.current ? ' current' : ''}" data-glow>
        <div class="oc-head"><button type="button" class="oc-name" data-usage-key="${esc(o.key)}">${esc(o.name)}</button>${act}</div>
        <div class="oc-meta">${state}${o.ide ? `<span>${esc(o.ide)}</span>` : ''}${who}</div>
        ${agents ? `<ul class="oc-agents">${agents}</ul>` : ''}
      </article>`
  }

  const cardsHtml = list => (list?.length ? list.map(card).join('') : '')

  function create(el) {
    let list = window.DetectWatch?.last().orchestrations || []
    const paint = () => {
      el.innerHTML = cardsHtml(list)
      el.hidden = !list.length
    }
    document.addEventListener('detected', e => { list = e.detail?.orchestrations || []; paint() })
    el.addEventListener('click', e => {
      const add = e.target.closest('[data-oc-add]')
      if (add) return window.DetectAdd?.open(list.find(o => o.key === add.dataset.ocAdd))
      const sw = e.target.closest('[data-oc-switch]')
      if (!sw) return
      const p = window.ProjectMenu?.data?.()?.projects?.find(x => x.id === sw.dataset.ocSwitch)
      if (p) window.ProjectMenu.switchTo(p)
    })
    paint()
    return { paint }
  }

  window.OrchCards = { cardsHtml, create }
})()
