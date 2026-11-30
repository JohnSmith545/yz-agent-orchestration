// The brief on the Agents page (the user, 2026-11-28: "on the /agents still be able to show it, but not as much as
// inside the evaluation, i just wanna know the F1 score, time, and token consumption briefly there"). Three cards:
// F1 score, time per job, tokens. Each has an icon tile, its number, one muted line, a 30 day bar strip (time and
// tokens only: the scorecard has no per day numbers, so the F1 card draws no strip) and a link to the Evaluation
// page, where the full numbers are. Built from the same pure views the full strips use (score-view.js,
// time-view.js, token-view.js), so the two pages can never disagree.
//
//   PURE: BriefView.cards({ score, time, tokens }, states) -> [{ key, title, value, sub, foot, bars, href, link, icon, empty }]
//         BriefView.html(cards) -> string
//
// `states` says per key whether its read is loading, failed or loaded (brief-strip.js keeps it). A card with an
// answer shows it, even after a later read failed (the last good numbers stay). A card with NO answer yet says
// Loading… or Could not be read: never a claim that there is no data, which it does not know yet.
//
// An answer that holds nothing never puts a view's long sentence ('Not enough data yet', 'None in the last 30 days')
// where the big number goes, nor glues words that do not read ('Nothing finished yet finished'): the number is a
// dash and the reason goes on the muted line.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  // each link lands on its own strip: evaluation-page.js reads ?part= and scrolls to it
  const HREF = { f1: '#/evaluation', time: '#/evaluation?part=time', tokens: '#/evaluation?part=tokens' }
  const DASH = '–'
  const WAIT = { loading: 'Loading…', failed: 'Could not be read' }
  // token-view.js's words while the first read of the transcripts runs (its tiles say the same; a test pins the two)
  const READING = 'Still reading the transcripts.'
  const ICON = {
    f1: ['M4 19h16', 'M7 15l3.5-4 3 2.5L18 8'],
    time: ['M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z', 'M12 7.5V12l3 2'],
    tokens: ['M12 3.5 20 8v8l-8 4.5L4 16V8Z', 'M4 8l8 4.5L20 8', 'M12 12.5V20.5'],
  }
  const byKey = list => Object.fromEntries((list || []).map(t => [t.key, t]))
  /** A card with no answer yet: a dash, and Loading… or Could not be read under the title. */
  const waiting = (base, state) => ({ ...base, value: DASH, sub: state === 'failed' ? WAIT.failed : WAIT.loading, foot: '', bars: [], empty: true })

  function f1Card(score, state) {
    const base = { key: 'f1', title: 'F1 score', href: HREF.f1, link: 'Evaluation', icon: ICON.f1, bars: [] }
    if (!score) return waiting(base, state)
    const t = byKey(window.ScoreView.tiles(score, 1))
    const delivered = Number(score.counts?.delivered) || 0
    const foot = `${delivered} delivered in ${score.window?.days || 30} days`
    if (t.f.empty) return { ...base, value: DASH, sub: t.f.number, foot, empty: true }
    return { ...base, value: t.f.number, sub: `precision ${t.precision.number} · recall ${t.recall.number}`, foot, empty: false }
  }

  function timeCard(time, state) {
    const base = { key: 'time', title: 'Time per job', href: HREF.time, link: 'Pipeline time', icon: ICON.time }
    if (!time) return waiting(base, state)
    const t = byKey(window.TimeView.tiles(time, 'auto')) // 'auto' is TimeView.UNITS' Auto switch
    const finished = !t.finished.empty
    // nothing finished: Time per job is empty too; finished work with no start dated: the view's own Not enough data
    const sub = !t.took.empty ? 'median' : finished ? t.took.number : 'No finished job yet'
    return { ...base, value: t.took.empty ? DASH : t.took.number, sub, foot: finished ? `${t.finished.number} finished` : '', bars: window.TimeView.barModel(time), empty: !!t.took.empty }
  }

  function tokensCard(tokens, state) {
    const base = { key: 'tokens', title: 'Tokens', href: HREF.tokens, link: 'Pipeline tokens', icon: ICON.tokens }
    if (!tokens) return waiting(base, state)
    const t = byKey(window.TokenView.tiles(tokens))
    const bars = window.TokenView.barModel(tokens, 'tokens')
    const building = !!tokens.building
    // none in the window: the view's words for it ('None in the last 30 days'; never 'yet', an older window can have
    // some), or, while the first read of the transcripts runs, its words for that
    if (t.tokens.empty) return { ...base, value: DASH, sub: building ? READING : t.tokens.number, foot: '', bars, empty: true }
    // The dollar figure is an ESTIMATE at API prices (token-view.js says about). The line under the title says so
    // first, so the big number never reads as a bill.
    const value = t.cost.empty ? t.tokens.number : String(t.cost.number).replace(/^about /, '')
    // with no price the tokens are the number already, so the line does not say them twice
    const sub = [t.cost.empty ? null : 'est. cost', t.cost.empty ? null : t.tokens.number, t.cache.empty ? null : `${t.cache.number} cached`].filter(Boolean).join(' · ')
    // while building, the numbers so far are partial: the foot says so in place of the tokens a job
    const foot = building ? READING : t.perJob.empty ? '' : `${t.perJob.number} a job`
    return { ...base, value, sub, foot, bars, empty: false }
  }

  const cards = ({ score, time, tokens } = {}, states = {}) => [f1Card(score, states.score), timeCard(time, states.time), tokensCard(tokens, states.tokens)]

  // no bars (the F1 card, or a card still waiting): no strip at all, never an empty 34 px band
  const barsHtml = bars => (bars.length ? `<div class="bf-bars" aria-hidden="true">${bars.map(b => `<span style="height:${Math.max(2, Number(b.height) || 0)}%"${Number(b.height) ? ' class="on"' : ''}></span>`).join('')}</div>` : '')

  // bf-empty, never a bare `empty`: styles.css styles .empty globally (padding 18px, 13px type), which padded the card
  const card = c => `<article class="bf-card${c.empty ? ' bf-empty' : ''}" data-glow data-brief="${esc(c.key)}">
      <div class="bf-top">
        <span class="bf-tile" aria-hidden="true"><svg viewBox="0 0 24 24">${c.icon.map(d => `<path d="${esc(d)}"/>`).join('')}</svg></span>
        <span class="bf-words"><span class="bf-title">${esc(c.title)}</span><span class="bf-sub">${esc(c.sub)}</span></span>
        <span class="bf-value">${esc(c.value)}</span>
      </div>
      <div class="bf-foot">
        ${barsHtml(c.bars)}
        <div class="bf-line"><span>${esc(c.foot)}</span><a href="${esc(c.href)}">${esc(c.link)}</a></div>
      </div>
    </article>`

  const html = list => list.map(card).join('')

  window.BriefView = { cards, html }
})()
