// The Evaluation page (#/evaluation; the user, 2026-11-28: "add evaluation ... to monitor how many more outputs i
// need to measure its performance, and you can transfer the pipeline scores there"). Top to bottom: Outputs still
// needed (eval-need.js), then the full Pipeline score, Pipeline time and Pipeline tokens strips, the same files the
// Agents page used to show (score-strip.js, time-strip.js, token-strip.js), moved here unchanged. The Agents page
// keeps a brief of them (brief-strip.js).
//
//   EvaluationPage.open(params)   the shell calls it when #/evaluation shows
//   EvaluationPage.close()        and this when another page shows
(() => {
  const REFRESH_MS = 60_000
  let mounted = false
  let showing = false
  let parts = []
  let timer = null

  function mount() {
    const section = document.getElementById('evaluationView')
    // The flask tile and one sentence, no heading: the shell's page header already says Evaluation (h1#pageTitle),
    // and that stays the page's ONE h1.
    section.innerHTML = `<header class="ev-head">
        <span class="ev-tile" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10 3h4"/><path d="M10.5 3v5.4a6.6 6.6 0 1 0 3 0V3"/><path d="M6.2 14.5h11.6"/><path d="M10.2 17.6h.01"/><path d="M13.4 16.8h.01"/></svg></span>
        <p class="ev-sub">How well the pipeline works, and how far the numbers can be trusted yet</p>
      </header>
      <div class="ev-grid">
        <section class="ev-need" id="evNeed" aria-label="Outputs still needed" data-glow></section>
        <div class="psc" id="evScore"></div>
        <div class="psc ptm" id="evTime"></div>
        <div class="psc ptk" id="evTokens"></div>
      </div>`
    parts = [
      window.EvalNeed?.create(section.querySelector('#evNeed')),
      window.ScoreStrip?.create(section.querySelector('#evScore')),
      window.TimeStrip?.create(section.querySelector('#evTime')),
      window.TokenStrip?.create(section.querySelector('#evTokens')),
    ].filter(Boolean)
    // The header's Refresh reads every part again while this page shows (as subagents-page.js does). Wired here,
    // once: before the first open there is nothing to refresh.
    document.getElementById('refresh')?.addEventListener('click', () => showing && refresh())
    // The scorecard's See these in the log sends `pipeline-log` { filter }; the Log is in the Agents page panel, which
    // heard it while the scorecard sat on that page. Now it is here: go there, and the panel opens on that filter
    // (pipeline-panel.js reads #/agents?log=<filter>).
    section.addEventListener('pipeline-log', e => window.Shell?.go(`#/agents?log=${encodeURIComponent(e.detail?.filter || 'all')}`))
    mounted = true
  }

  const refresh = () => parts.forEach(p => p.refresh())

  window.EvaluationPage = {
    open() {
      if (!mounted) mount()
      showing = true
      refresh()
      clearInterval(timer)
      timer = setInterval(refresh, REFRESH_MS)
    },
    close() {
      showing = false
      clearInterval(timer)
      timer = null
    },
  }
})()
