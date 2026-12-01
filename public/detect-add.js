// Add a detected orchestration as a project (the user, 2026-11-28: "will add that as project 2"; "i'm currently using
// Flinki agent orchestration ... this is my default orchestration already, so the orchestration name should be
// associated with the project and can be cloned to another project"). A small in-page dialog: the name (the folder
// name by default), the folder (the detected one, editable: the server refuses a folder inside a git repository and
// names the repository folder to use instead), and which orchestration the new project starts with: the one this
// dashboard's project uses now (cloned, the default) or any saved in the Orchestration bank. It posts to the
// existing POST /api/projects (projects-routes.mjs), which copies that orchestration into the new project and
// records which bank entry it came from, so the name stays with the project. It sends no sessionCwdMatch: the
// server takes the last part of the folder it is given, so an edited folder never keeps the detected one's name.
// An empty folder field sends the detected folder. The server error is shown in the
// dialog, which stays open so the user can fix the name and try again.
//
// ⚠️ IT NEVER SWITCHES PROJECT: the toast after it offers Switch. That button is plain data,
// { label: 'Switch', kind: 'event', name: 'switch-project', id, projectName }, never a function: notify.js keeps an
// action only when it knows its kind and saves a JSON copy of it in the alerts history. Its click comes back here
// as a `notify:action` event and goes to ProjectMenu.switchTo, the same switch (and waiting screen) as the menu.
//
// FOCUS: Escape or Cancel closes the dialog and focus goes back to what had it. The Add as project button of a
// toast is gone by then (notify.js removes the toast on click), so focus then goes to the Project menu button, where
// the new project is listed.
//
//   PURE: DetectAdd.body(orch, { name, repo, start }), DetectAdd.dialogHtml(orch, { current, bank }),
//         DetectAdd.addedToast(project) -> { html, action }
//   POST: DetectAdd.send(orch, form, fetchFn?) -> { project } | { error }, never a throw (fetch injected in the tests)
//   GET:  DetectAdd.context(fetchFn?) -> { current: { name, orchestration }, bank }, never a throw. The bank FIRST,
//         then the projects: on a fresh install the first bank read saves the orchestration in use, and only after
//         that does the project list name it, so asked together the first dialog said Same as Flinki with no name.
//         The bank answer's `used` name is the fallback when the project list still has none.
//   DOM:  DetectAdd.open(orch)
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  const body = (orch, { name, repo, start } = {}) => ({ name: String(name || orch.name).trim(), repo: String(repo || '').trim() || orch.folder, start: start || 'same' })

  function dialogHtml(orch, { current, bank } = {}) {
    const same = `Same as ${current?.name || 'this project'}${current?.orchestration ? ` (${current.orchestration})` : ''}`
    const opts = [`<option value="same">${esc(same)}</option>`, ...(bank || []).map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`)].join('')
    return `<div class="dt-veil"><form class="dt-dialog" role="dialog" aria-modal="true" aria-labelledby="dtTitle">
        <h2 id="dtTitle">Add ${esc(orch.name)} as a project</h2>
        <label>Name<input name="name" maxlength="40" value="${esc(orch.name)}" autocomplete="off" required></label>
        <label>Folder<input name="repo" value="${esc(orch.folder)}" spellcheck="false" autocomplete="off" required></label>
        <label>Orchestration<select name="start">${opts}</select></label>
        <p class="dt-note">The orchestration is copied into the new project. The dashboard stays on ${esc(current?.name || 'this project')} until you switch.</p>
        <p class="dt-error" role="alert" hidden></p>
        <div class="dt-buttons"><button type="button" data-dt-cancel>Cancel</button><button type="submit" class="primary">Add project</button></div>
      </form></div>`
  }

  /** The toast once it is added: the name escaped, and the Switch button as plain data (none without an id). */
  const addedToast = p => ({
    html: `<b>${esc(p?.name)}</b> is now a project.`,
    action: p?.id ? { label: 'Switch', kind: 'event', name: 'switch-project', id: p.id, projectName: String(p.name || p.id) } : undefined,
  })

  /** POST /api/projects (201 { ok, project: { id, name } }): the project, or the server error in its own words. */
  async function send(orch, form, fetchFn = fetch) {
    try {
      const r = await fetchFn('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(orch, form)) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) return { error: j?.error || `Not added (${r.status}).` }
      return { project: j?.project || null }
    } catch {
      return { error: 'Not added: the dashboard did not answer. Try again.' }
    }
  }

  /** The current project (its orchestration's name) and the bank; either missing still leaves the default. */
  async function context(fetchFn = fetch) {
    const get = async url => {
      try {
        // a timeout, so one request that never answers cannot leave `opening` set and every later click doing nothing
        const r = await fetchFn(url, { cache: 'no-store', signal: AbortSignal.timeout?.(8000) })
        return r.ok ? await r.json() : null
      } catch {
        return null
      }
    }
    const bank = await get('/api/orchestrations') // first: see GET above
    const projects = await get('/api/projects')
    const cur = projects?.projects?.find?.(p => p.current) || projects?.current
    return {
      current: { name: cur?.name, orchestration: cur?.orchestration?.name || bank?.used?.name },
      bank: Array.isArray(bank?.entries) ? bank.entries : [],
    }
  }

  window.DetectAdd = { body, dialogHtml, addedToast, send, context, open }
  if (!window.document?.addEventListener) return // the tests load the pure part with no page

  document.addEventListener('notify:action', e => {
    const a = e.detail
    if (a?.name === 'switch-project' && typeof a.id === 'string' && a.id) window.ProjectMenu?.switchTo?.({ id: a.id, name: String(a.projectName || a.id) })
  })

  // ONE dialog at a time: a second click (another toast, the alerts history) focuses the open one.
  let veil = null
  let opening = false
  async function open(orch) {
    if (!orch?.folder) return
    if (veil) return veil.querySelector('input[name="name"]')?.focus()
    if (opening) return
    opening = true
    const opener = document.activeElement
    let ctx
    try {
      ctx = await context()
    } finally {
      opening = false
    }
    const host = document.createElement('div')
    host.innerHTML = dialogHtml(orch, ctx)
    // `el` is THIS dialog: a send that answers after Escape (and a new dialog opened since) must not close the new one
    const el = host.firstElementChild
    veil = el
    document.body.append(el)
    const form = el.querySelector('form')
    const err = form.querySelector('.dt-error')
    const submit = form.querySelector('button[type="submit"]')

    // on the document, not the dialog: a click on the veil leaves the focus on the page, and Escape still closes
    const onKey = e => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault() // the shell then leaves its chat drawer open: one Escape closes one thing
        close()
      }
    }
    function close() {
      if (!el.isConnected) return
      el.remove()
      if (veil === el) veil = null
      document.removeEventListener('keydown', onKey)
      if (opener && opener !== document.body) opener.focus?.()
      // a removed or hidden opener cannot take the focus
      if (!document.activeElement || document.activeElement === document.body) document.getElementById('projectButton')?.focus()
    }
    document.addEventListener('keydown', onKey)
    el.querySelector('[data-dt-cancel]').addEventListener('click', close)
    form.addEventListener('submit', async e => {
      e.preventDefault()
      if (submit.disabled) return
      const data = Object.fromEntries(new FormData(form))
      submit.disabled = true
      submit.textContent = 'Adding…'
      err.hidden = true
      const out = await send(orch, data)
      if (out.error) {
        if (!el.isConnected) return // closed while it was sent, and not added
        submit.disabled = false
        submit.textContent = 'Add project'
        err.textContent = out.error
        err.hidden = false
        return submit.focus()
      }
      close()
      window.ProjectMenu?.reload?.()
      const t = addedToast(out.project || { name: body(orch, data).name })
      window.Notifier?.toast(t.html, { kind: 'agent', action: t.action })
    })
    form.querySelector('input[name="name"]').focus()
  }
})()
