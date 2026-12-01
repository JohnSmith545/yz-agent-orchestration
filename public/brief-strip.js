// The brief on the Agents page, the DOM half (brief-view.js is the pure half): reads the 30 day scorecard, Pipeline
// time and Pipeline tokens, and paints the three cards. agents-page.js calls refresh() whenever it re-reads the
// pipeline, as it did for the three full strips that moved to the Evaluation page.
//
//   BriefStrip.create(el) -> { refresh() }
//
// Rules it keeps, as the full strips do: a failed read keeps the last numbers it had; the newest refresh always wins;
// the cards are swapped only when their HTML changed, so a refresh with the same numbers never drops a focused link.
// Per key it also keeps whether its read is loading, failed or loaded, so a card with no answer yet says Loading… or
// Could not be read (brief-view.js), never that there is no data.
(() => {
  const read = async url => {
    try {
      const r = await fetch(url)
      return r.ok ? await r.json() : null
    } catch {
      return null
    }
  }
  function create(el) {
    el.setAttribute('aria-label', 'At a glance')
    const last = { score: null, time: null, tokens: null }
    const states = { score: 'loading', time: 'loading', tokens: 'loading' }
    let shown = ''
    let seq = 0
    const paint = () => {
      const html = window.BriefView.html(window.BriefView.cards(last, states))
      if (html !== shown) el.innerHTML = shown = html
    }
    paint()
    async function refresh() {
      const mine = ++seq
      const [score, time, tokens] = await Promise.all([read('/api/score?days=30'), read('/api/time?days=30'), read('/api/tokens?days=30')])
      if (mine !== seq) return // a newer refresh went out meanwhile: its answer wins
      for (const [k, v] of Object.entries({ score, time, tokens })) {
        states[k] = v ? 'loaded' : 'failed'
        if (v) last[k] = v // a failed read keeps the last good answer, and the card shows that
      }
      paint()
    }
    return { refresh }
  }
  window.BriefStrip = { create }
})()
