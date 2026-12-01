# UI Enhancement and Evaluation Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the approved redesign to the Agents page (same rail, same diagram, restyled), move the full pipeline numbers to a new Evaluation page with a flask icon, show only brief F1, time and token cards on Agents, and make the diagram scale to fit its box instead of scrolling sideways.

**Architecture:** Every colour stays a CSS custom property in `public/styles.css`, so the redesign starts with new token values for light and dark. New behaviour lives in small IIFE files on `window.X`, split into a pure half (tested in a `vm` with a bare `window`) and a DOM half. The existing Score, Time and Token strips move unchanged to the Evaluation page, and the Agents page builds its brief cards from the same `ScoreView`, `TimeView` and `TokenView` pure functions.

**Tech Stack:** Node 20, zero dependencies, plain HTML/CSS/JS, `node:test`, `node:vm`.

**Spec:** the approved design canvas https://claude.ai/artifact/7oVMGfrSdEi8ws4JL4jtf2. Local copies are in `C:\Users\jjt_j\AppData\Local\Temp\claude\36ebab0260f7c75a\80932bb5-0320-4ca8-a851-de5f27fff28b\scratchpad\yz-redesign\project\`: `Main.dc.html` (Agents, dark), `Evaluation.dc.html` (Evaluation, dark), `MainLight.dc.html` and `EvaluationLight.dc.html` (light copies). The user's words: "i love that UI update, please apply that and the evaluation on this current building session, it just remove the scroll button on the diagram, it should be scalable." And earlier: "do not change my current /agent diagram nor the sidebars it's perfect, just enhance the ui."

## Global Constraints

- Do not change the rail's groups, links or order, except to add the one Evaluation link. Do not change the diagram's layout maths (`public/pipeline-layout.js`): node sizes, positions, edges and labels stay as they are.
- Zero dependencies. No build step. Browser files are IIFEs that set `window.<Name>`. Fonts stay the vendored Inter and JetBrains Mono (offline), never Google Fonts.
- Every new browser file goes into `public/index.html` (script tag) and into `checkList` in `package.json` (`node --check public/<file>.js`). `test/check-list.test.mjs` fails otherwise.
- Every colour is a token from `public/styles.css`. No raw hex in any other stylesheet.
- Dark theme values, verbatim from the design: bg `#0E0E11`, rail `#111114`, card `#17171B`, cardHi `#1E1E23`, inset `rgba(255,255,255,0.04)`, border `rgba(255,255,255,0.075)`, borderHi `rgba(255,255,255,0.12)`, text `#F2F2F4`, muted `#9E9EAA`, line `rgba(255,255,255,0.42)`, lineDim `rgba(255,255,255,0.2)`, ok `#3DD68C`, warn `#F5B451`, bad `#F38A8A`.
- Light theme values, verbatim from the design: bg `#F6F6F7`, rail `#FBFBFC`, card `#FFFFFF`, cardHi `#F3F3F5`, inset `rgba(15,15,20,0.04)`, border `rgba(15,15,20,0.08)`, borderHi `rgba(15,15,20,0.12)`, text `#141418`, muted `#5D5D6A`, line `rgba(15,15,20,0.45)`, lineDim `rgba(15,15,20,0.22)`. Light keeps the CURRENT status colours (`--ok #1d8a4b`, `--warn #975800`, `--bad #c4322b`), because the design's light warn `#D08A10` fails 4.5:1 as text on white.
- Accent `#8B7CF6` in both themes. Accent used as text in light mode is `#564D99` (the design's `shade(accent, 0.38)`); a filled accent button in light mode is `#6A5EBB` (`shade(accent, 0.24)`). Accent glow: `rgba(139,124,246,0.85)` dark, `0.7` light. Spotlight: `0.09` dark, `0.06` light.
- Cards: 16 px outer radius, 1 px ring, 15 px inner radius. Icon tiles: 38 px square, 10 px radius, 1 px `borderHi` border, `cardHi` fill, 18 px icon at stroke 1.7.
- Motion is calm and honours `prefers-reduced-motion: reduce` (no spin, no glow tracking, no ripple).
- Copy: plain English, no em dashes, every server value through `UI.esc` (or the file's own `esc`).
- Every `localStorage` access is in try/catch.
- Phone width: no horizontal page scroll at 390 px. Cards stack to one column under 720 px.
- Commits: the repo's git user is the sole author. NO `Co-Authored-By` line, no AI attribution of any kind. No double quotes or apostrophes in commit message bodies.
- Before each commit: `npm run check` and `npm test` both pass.

## File Structure

| File | New or changed | One job |
| --- | --- | --- |
| `public/styles.css` | changed | The token values for both themes, plus the new tokens `--card-hi`, `--inset`, `--line-hi`, `--glow`, `--spot`, `--accent-text`, `--accent-fill`, `--bar-lo`, `--line-dim` |
| `public/pipeline-fit.js` | new | Pure: the scale and offset that fit the diagram into its box |
| `public/pipeline-view.js` | changed | `draw()` applies the fit instead of letting the box scroll |
| `public/pipeline.css` | changed | `.pl-wrap` stops scrolling; the canvas scales from its top left corner; restyled nodes |
| `public/evaluation-page.js` | new | The `#/evaluation` page: mounts the Score, Time and Token strips and the Outputs still needed card |
| `public/eval-need.js` | new | Pure: judged outputs each score still needs at 95% confidence |
| `public/evaluation.css` | new | The Evaluation page layout and the Outputs still needed card |
| `public/brief-view.js` | new | Pure: the three brief cards on the Agents page (F1, time per job, tokens) |
| `public/brief-strip.js` | new | DOM: fetches score, time and tokens and paints the brief cards |
| `public/brief.css` | new | The brief cards |
| `public/flow-stepper.js` | new | Pure plus paint: the selected ticket as a stepper at the top of the panel |
| `public/glow.js` | new | DOM: the cursor spotlight on `[data-glow]` cards |
| `public/agents-page.js` | changed | Brief cards replace the three strips; the stepper paints on every render |
| `public/shell.js` | changed | Registers the `evaluation` view, its title, section, page object and rail link |
| `public/index.html` | changed | The new section, stylesheets and scripts |
| `package.json` | changed | `checkList` gains the new files |
| `test/pipeline-fit.test.mjs`, `test/eval-need.test.mjs`, `test/evaluation-page.test.mjs`, `test/brief-view.test.mjs`, `test/flow-stepper.test.mjs`, `test/theme-tokens.test.mjs` | new | One test file per unit |

Known overlaps with open pull requests in `Yz31LL/yz-agent-orchestration`: PR 9 (diagram width), PR 11 (Master insight), PRs 12 and 13 (Human review). Before Task 2 and Task 7, run `git fetch origin && git log --oneline main..origin/main` and rebase onto main if any of them merged; the Task 2 change to `draw()` must keep whatever PR 9 put there.

---

### Task 1: Theme tokens for the redesign

**Files:**
- Modify: `public/styles.css` (the `:root` block from line 25 and the `:root[data-theme="dark"]` block)
- Test: `test/theme-tokens.test.mjs`

**Interfaces:**
- Produces: token names every later task uses: `--bg`, `--surface` (card), `--surface-2` (cardHi), `--inset`, `--line` (border), `--line-strong` (kept for old rules), `--line-hi` (borderHi), `--ink` (text), `--muted`, `--line-dim`, `--accent`, `--accent-text`, `--accent-fill`, `--glow`, `--spot`, `--bar-lo`, `--ok`, `--warn`, `--bad`, `--radius-card: 16px`.

- [ ] **Step 1: Write the failing test**

```js
// test/theme-tokens.test.mjs
// The redesign's palette (design canvas 7oVMGfrSdEi8ws4JL4jtf2): exact values per theme, and text contrast held.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const css = fs.readFileSync(path.join(HERE, '..', 'public', 'styles.css'), 'utf8')

/** The declarations inside the first block whose selector is exactly `sel`. */
function block(sel) {
  const at = css.indexOf(`${sel} {`)
  assert.ok(at >= 0, `no ${sel} block`)
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('\n}', at))
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]))
}
const light = block(':root')
const dark = block(':root[data-theme="dark"]')

test('dark mode takes the design values', () => {
  assert.equal(dark['--bg'].toLowerCase(), '#0e0e11')
  assert.equal(dark['--surface'].toLowerCase(), '#17171b')
  assert.equal(dark['--surface-2'].toLowerCase(), '#1e1e23')
  assert.equal(dark['--ink'].toLowerCase(), '#f2f2f4')
  assert.equal(dark['--muted'].toLowerCase(), '#9e9eaa')
  assert.equal(dark['--line'], 'rgba(255,255,255,0.075)')
  assert.equal(dark['--line-hi'], 'rgba(255,255,255,0.12)')
  assert.equal(dark['--ok'].toLowerCase(), '#3dd68c')
  assert.equal(dark['--warn'].toLowerCase(), '#f5b451')
  assert.equal(dark['--bad'].toLowerCase(), '#f38a8a')
  assert.equal(dark['--accent'].toLowerCase(), '#8b7cf6')
  assert.equal(dark['--accent-text'].toLowerCase(), '#8b7cf6')
})

test('light mode takes the design values and keeps its readable status colours', () => {
  assert.equal(light['--bg'].toLowerCase(), '#f6f6f7')
  assert.equal(light['--surface'].toLowerCase(), '#ffffff')
  assert.equal(light['--surface-2'].toLowerCase(), '#f3f3f5')
  assert.equal(light['--ink'].toLowerCase(), '#141418')
  assert.equal(light['--muted'].toLowerCase(), '#5d5d6a')
  assert.equal(light['--accent'].toLowerCase(), '#8b7cf6')
  assert.equal(light['--accent-text'].toLowerCase(), '#564d99')
  assert.equal(light['--accent-fill'].toLowerCase(), '#6a5ebb')
  assert.equal(light['--ok'].toLowerCase(), '#1d8a4b')
  assert.equal(light['--warn'].toLowerCase(), '#975800')
  assert.equal(light['--bad'].toLowerCase(), '#c4322b')
})

/** WCAG relative luminance contrast of two #rrggbb colours. */
function contrast(a, b) {
  const lum = hex => {
    const [r, g, b2] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2
  }
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

test('text and muted text stay readable on the page and on a card, in both themes', () => {
  for (const t of [light, dark]) {
    for (const bg of ['--bg', '--surface', '--surface-2']) {
      assert.ok(contrast(t['--ink'], t[bg]) >= 7, `ink on ${bg}`)
      assert.ok(contrast(t['--muted'], t[bg]) >= 4.5, `muted on ${bg}`)
      assert.ok(contrast(t['--accent-text'], t[bg]) >= 4.5, `accent text on ${bg}`)
    }
  }
})

test('every new token exists in both themes', () => {
  for (const name of ['--inset', '--line-hi', '--line-dim', '--accent-text', '--accent-fill', '--glow', '--spot', '--bar-lo']) {
    assert.ok(light[name], `light ${name}`)
    assert.ok(dark[name], `dark ${name}`)
  }
  assert.equal(light['--radius-card'], '16px')
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/theme-tokens.test.mjs`
Expected: FAIL on the first assertion (`--bg` is `#f6f6f7` in light already, but dark `--bg` is not `#0e0e11`, and `--accent-text` is missing).

- [ ] **Step 3: Change the tokens**

In `public/styles.css`, inside `:root`, set these values (keep every other existing token; change only the ones listed, add the new ones after `--accent-soft`):

```css
  --bg: #f6f6f7;
  --surface: #ffffff;
  --surface-2: #f3f3f5;
  --ink: #141418;
  --muted: #5d5d6a;
  --line: rgba(15,15,20,0.08);
  --line-strong: #cfcfd7;
  --accent: #8b7cf6;
  --accent-ink: #ffffff;
  --accent-soft: rgba(139,124,246,0.1);
  --inset: rgba(15,15,20,0.04);
  --line-hi: rgba(15,15,20,0.12);
  --line-dim: rgba(15,15,20,0.22);
  --accent-text: #564d99;
  --accent-fill: #6a5ebb;
  --glow: rgba(139,124,246,0.7);
  --spot: rgba(139,124,246,0.06);
  --bar-lo: rgba(15,15,20,0.12);
  --radius-card: 16px;
```

Inside `:root[data-theme="dark"]` (line 92; theme.js sets `data-theme` for System too, so there is no separate media block):

```css
  --bg: #0e0e11;
  --surface: #17171b;
  --surface-2: #1e1e23;
  --surface-3: #25252b;
  --ink: #f2f2f4;
  --muted: #9e9eaa;
  --line: rgba(255,255,255,0.075);
  --line-strong: rgba(255,255,255,0.16);
  --accent: #8b7cf6;
  --accent-ink: #ffffff;
  --accent-soft: rgba(139,124,246,0.16);
  --inset: rgba(255,255,255,0.04);
  --line-hi: rgba(255,255,255,0.12);
  --line-dim: rgba(255,255,255,0.2);
  --accent-text: #8b7cf6;
  --accent-fill: #8b7cf6;
  --glow: rgba(139,124,246,0.85);
  --spot: rgba(139,124,246,0.09);
  --bar-lo: rgba(255,255,255,0.13);
  --ok: #3dd68c;
  --warn: #f5b451;
  --bad: #f38a8a;
```

Where `--accent` is used as TEXT in existing stylesheets (`grep -n "color: var(--accent)" public/*.css`), change it to `var(--accent-text)`. Where it is a filled button background, change it to `var(--accent-fill)`. Update the favicon fill in `public/index.html` line 8 from `%234a4ed4` to `%238b7cf6`.

- [ ] **Step 4: Run the tests**

Run: `node --test test/theme-tokens.test.mjs && npm test`
Expected: PASS. If `test/css.test.mjs` pins an old token value, update that pin to the new value in the same commit and say why in the test comment.

- [ ] **Step 5: Commit**

```bash
git add public/styles.css public/index.html public/*.css test/theme-tokens.test.mjs
git commit -m "Give the dashboard the redesign palette in light and dark"
```

---

### Task 2: The diagram scales to fit instead of scrolling

**Files:**
- Create: `public/pipeline-fit.js`
- Modify: `public/pipeline-view.js:79-108` (`draw`)
- Modify: `public/pipeline.css:12-16` (`.pl-wrap`, `.pl-canvas`)
- Modify: `public/index.html` (script tag before `pipeline-view.js`), `package.json` (`checkList`)
- Test: `test/pipeline-fit.test.mjs`

**Interfaces:**
- Produces: `window.PipelineFit.fit(layWidth, layHeight, boxWidth)` returns `{ scale, left, height }`. `scale` is in (0, 1]; `left` is the canvas offset in px that centres it; `height` is the box height in px after scaling.

- [ ] **Step 1: Write the failing test**

```js
// test/pipeline-fit.test.mjs
// The Agents diagram fits its box: never wider than the box (no sideways scroll), never enlarged past 1.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
vm.runInContext(read('pipeline-fit.js'), ctx)
const F = ctx.window.PipelineFit

test('a diagram narrower than its box keeps its size and is centred', () => {
  assert.deepEqual({ ...F.fit(800, 400, 1000) }, { scale: 1, left: 100, height: 400 })
})

test('a diagram wider than its box shrinks to the box width, height scaled with it', () => {
  const r = F.fit(1600, 600, 1000)
  assert.equal(r.scale, 0.625)
  assert.equal(r.left, 0)
  assert.equal(r.height, 375)
})

test('a zero or missing box width draws at full size rather than vanishing', () => {
  assert.deepEqual({ ...F.fit(800, 400, 0) }, { scale: 1, left: 0, height: 400 })
  assert.deepEqual({ ...F.fit(800, 400, undefined) }, { scale: 1, left: 0, height: 400 })
})

test('the box no longer scrolls sideways', () => {
  const css = read('pipeline.css')
  const wrap = css.match(/\.pl-wrap\s*\{([^}]*)\}/)[1]
  assert.doesNotMatch(wrap, /overflow-x:\s*auto/)
  assert.match(wrap, /overflow:\s*hidden/)
  assert.match(css, /\.pl-canvas\s*\{[^}]*transform-origin:\s*0 0/)
})

test('draw() uses the fit', () => {
  assert.match(read('pipeline-view.js'), /PipelineFit\.fit\(/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/pipeline-fit.test.mjs`
Expected: FAIL with `ENOENT` for `pipeline-fit.js`.

- [ ] **Step 3: Write `public/pipeline-fit.js`**

```js
// How the Agents diagram fits its box (the user, 2026-11-28: "remove the scroll button on the diagram, it should be
// scalable"). pipeline-layout.js lays the boxes out for the width it is given, but a wide pipeline (five producers
// side by side) can still come out wider than the box, and the box used to scroll sideways. Now the canvas shrinks
// with a CSS transform until it fits, and is never enlarged past its natural size (text would blur and the boxes
// would no longer match the rest of the page).
//
//   PURE: PipelineFit.fit(layWidth, layHeight, boxWidth) -> { scale, left, height }
//     scale   0 < scale <= 1, applied as transform: scale(s) from the canvas top left corner
//     left    the canvas offset in px that centres it when it is narrower than the box
//     height  the box height after scaling, so nothing under the diagram overlaps it
(() => {
  function fit(layWidth, layHeight, boxWidth) {
    const w = Number(layWidth) || 0
    const h = Number(layHeight) || 0
    const box = Number(boxWidth) || 0
    if (!box || !w) return { scale: 1, left: 0, height: h }
    const scale = Math.min(1, box / w)
    const left = scale < 1 ? 0 : Math.round((box - w) / 2)
    return { scale, left, height: Math.round(h * scale) }
  }
  window.PipelineFit = { fit }
})()
```

- [ ] **Step 4: Use it in `draw()`**

In `public/pipeline-view.js`, inside `draw(force)`, after the three `st.svg.setAttribute(...)` lines, add:

```js
      // fit the box, never scroll it (pipeline-fit.js): shrink a wide canvas, centre a narrow one
      const f = window.PipelineFit.fit(lay.width, lay.height, width)
      st.canvas.style.transform = f.scale < 1 ? `scale(${f.scale})` : ''
      st.canvas.style.marginLeft = `${f.left}px`
      box.style.height = `${f.height}px`
```

`box` is the element `PipelineView.create` was given (`#plDiagram`). Its padding moves onto the canvas (see CSS below) so the height is exact.

In `public/pipeline.css`, replace the two rules at lines 12 to 16 (and their comment) with:

```css
/* It fits the width it is given (pipeline-layout.js), and when even that is wider than the box the canvas shrinks
   to fit (pipeline-fit.js): the box never scrolls. The canvas scales from its top left corner, and draw() sets the
   box height to the scaled height so the details under it never overlap. */
.pl-wrap { width: 100%; overflow: hidden; position: relative; }
.pl-canvas { position: relative; transform-origin: 0 0; }
```

Remove the `margin: 0 auto` (centring is now `marginLeft` from the fit). Add `<script src="pipeline-fit.js"></script>` to `public/index.html` right before `<script src="pipeline-view.js"></script>`, and add `node --check public/pipeline-fit.js` to `checkList` right before `node --check public/pipeline-view.js`.

- [ ] **Step 5: Run the tests**

Run: `node --test test/pipeline-fit.test.mjs && npm run check && npm test`
Expected: PASS. Then open `http://127.0.0.1:<port>/#/agents` (see Task 8 for running a worktree server), narrow the window to 900 px and confirm: no sideways scrollbar under the diagram, boxes shrink, clicking a box still opens its details, and the Human review box (positioned by `HumanReview.place` in canvas coordinates) shrinks with the canvas.

- [ ] **Step 6: Commit**

```bash
git add public/pipeline-fit.js public/pipeline-view.js public/pipeline.css public/index.html package.json test/pipeline-fit.test.mjs
git commit -m "Shrink the Agents diagram to fit its box instead of scrolling sideways"
```

---

### Task 3: The Evaluation page, with the flask icon, holding the full pipeline numbers

**Files:**
- Create: `public/evaluation-page.js`, `public/evaluation.css`
- Modify: `public/shell.js` (after line 21 and after line 169), `public/index.html` (section, stylesheet, script), `package.json`
- Test: `test/evaluation-page.test.mjs`

**Interfaces:**
- Consumes: `ScoreStrip.create(el)`, `TimeStrip.create(el)`, `TokenStrip.create(el)`, each returning `{ refresh() }` (existing files, unchanged).
- Produces: `window.EvaluationPage = { open(params), close() }`; a section `#evaluationView` with children `#evNeed`, `#evScore`, `#evTime`, `#evTokens`. Task 4 fills `#evNeed`.

- [ ] **Step 1: Write the failing test**

```js
// test/evaluation-page.test.mjs
// The Evaluation page (#/evaluation): its rail link with the flask icon in the Quality group, its view in the shell,
// and the full Pipeline score, time and tokens strips living there.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const FLASK = ['M10 3h4', 'M10.5 3v5.4a6.6 6.6 0 1 0 3 0V3', 'M6.2 14.5h11.6', 'M10.2 17.6h.01', 'M13.4 16.8h.01']

function withShell() {
  const window = {}
  const ctx = { window, console: { warn: () => {} } }
  vm.runInNewContext(read('rail-groups.js'), ctx)
  vm.runInNewContext(read('shell.js'), ctx)
  return { R: window.RailGroups, Shell: window.Shell }
}

test('Evaluation has one rail link, in Quality after Learn, drawn as a flask', () => {
  const { R } = withShell()
  const quality = R.groups().find(g => g.id === 'quality')
  const views = quality.entries.map(e => e.view)
  assert.equal(views.at(-1), 'evaluation')
  assert.equal(views[views.indexOf('evaluation') - 1], 'learn')
  const link = R.linkFor('evaluation')
  assert.equal(link.href, '#/evaluation')
  assert.equal(link.label, 'Evaluation')
  for (const d of FLASK) assert.ok(link.icon.includes(`d="${d}"`), `flask path ${d}`)
})

test('the shell routes #/evaluation', () => {
  const { Shell } = withShell()
  assert.ok(Shell.views.includes('evaluation'))
})

test('the page has its section, its stylesheet and its script', () => {
  const html = read('index.html')
  assert.match(html, /<section id="evaluationView" aria-label="Evaluation" hidden><\/section>/)
  assert.match(html, /<link rel="stylesheet" href="evaluation.css">/)
  assert.ok(html.indexOf('evaluation-page.js') > html.indexOf('token-strip.js'), 'after the strips it mounts')
})

test('the Evaluation page mounts the three full strips', () => {
  const js = read('evaluation-page.js')
  assert.match(js, /ScoreStrip\?*\.create\(/)
  assert.match(js, /TimeStrip\?*\.create\(/)
  assert.match(js, /TokenStrip\?*\.create\(/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/evaluation-page.test.mjs`
Expected: FAIL (`evaluation` has no rail link).

- [ ] **Step 3: Register the view in `public/shell.js`**

After line 21 (`VIEWS.push('learn') ...`):

```js
  VIEWS.push('evaluation') // Evaluation (evaluation-page.js): #/evaluation, how far the numbers can be trusted and the full pipeline score, time and tokens
```

After the Learn `RailGroups.add` line (line 30):

```js
  // Evaluation: a lab flask (measuring how well the pipeline works), after Learn (the user, 2026-11-28: "an icon of a lab potion").
  window.RailGroups?.add('quality', { view: 'evaluation', href: '#/evaluation', label: 'Evaluation', icon: '<path d="M10 3h4"/><path d="M10.5 3v5.4a6.6 6.6 0 1 0 3 0V3"/><path d="M6.2 14.5h11.6"/><path d="M10.2 17.6h.01"/><path d="M13.4 16.8h.01"/>' }, { after: 'learn' })
```

After line 169 (the Learn `Object.assign` line):

```js
  Object.assign(TITLE, { evaluation: 'Evaluation' }), Object.assign(SECTION, { evaluation: 'evaluationView' }), Object.assign(PAGE, { evaluation: 'EvaluationPage' })
```

Update the header comment at the top of `rail-groups.js` (the Quality row) to read `Quality   QA, Lessons, Learn, Evaluation`.

- [ ] **Step 4: Write `public/evaluation-page.js`**

```js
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
  let parts = []
  let timer = null

  function mount() {
    const section = document.getElementById('evaluationView')
    section.innerHTML = `<header class="ev-head">
        <span class="ev-tile" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10 3h4"/><path d="M10.5 3v5.4a6.6 6.6 0 1 0 3 0V3"/><path d="M6.2 14.5h11.6"/><path d="M10.2 17.6h.01"/><path d="M13.4 16.8h.01"/></svg></span>
        <span class="ev-title"><h1>Evaluation</h1><span class="ev-sub">How well the pipeline works, and how far the numbers can be trusted yet</span></span>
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
    mounted = true
  }

  const refresh = () => parts.forEach(p => p.refresh())

  window.EvaluationPage = {
    open() {
      if (!mounted) mount()
      refresh()
      clearInterval(timer)
      timer = setInterval(refresh, REFRESH_MS)
    },
    close() {
      clearInterval(timer)
      timer = null
    },
  }
})()
```

`window.EvalNeed` is Task 4; until then `?.` skips it and the card stays empty.

- [ ] **Step 5: Write `public/evaluation.css`**

```css
/* The Evaluation page (evaluation-page.js): a flask header, then Outputs still needed and the three full strips,
   one column, the same width as the Agents page main column. Colours only from styles.css tokens. */
#evaluationView { display: flex; flex-direction: column; gap: 16px; }
.ev-head { display: flex; align-items: center; gap: 12px; }
.ev-tile {
  flex: none; width: 38px; height: 38px; display: grid; place-items: center;
  border-radius: 10px; border: 1px solid var(--line-hi); background: var(--surface-2); color: var(--ink);
}
.ev-tile svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.ev-title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ev-title h1 { margin: 0; font-size: 18px; font-weight: 600; }
.ev-sub { color: var(--muted); font-size: 13px; }
.ev-grid { display: flex; flex-direction: column; gap: 16px; }
```

- [ ] **Step 6: Wire it into the page**

In `public/index.html`: add `<section id="evaluationView" aria-label="Evaluation" hidden></section>` after the `learnView` section; add `<link rel="stylesheet" href="evaluation.css">` after `learn.css`; add `<script src="evaluation-page.js"></script>` after `<script src="token-strip.js"></script>`. In `package.json` `checkList`, append `&& node --check public/evaluation-page.js`.

- [ ] **Step 7: Run the tests**

Run: `node --test test/evaluation-page.test.mjs test/rail-groups.test.mjs && npm run check && npm test`
Expected: PASS. `test/rail-groups.test.mjs` asserts every view in `Shell.views` but `agent` has one rail link, so it covers the new one; if it pins the Quality group's exact list, add `'evaluation'` at its end.

- [ ] **Step 8: Commit**

```bash
git add public/evaluation-page.js public/evaluation.css public/shell.js public/rail-groups.js public/index.html package.json test/evaluation-page.test.mjs test/rail-groups.test.mjs
git commit -m "Add the Evaluation page with a flask icon and the full pipeline numbers"
```

---

### Task 4: Outputs still needed

**Files:**
- Create: `public/eval-need.js`
- Modify: `public/evaluation.css` (append), `public/index.html` (script before `evaluation-page.js`), `package.json`
- Test: `test/eval-need.test.mjs`

**Interfaces:**
- Consumes: `GET /api/score?days=30` (existing body: `precision {value, top, bottom}`, `recall {...}`, `accuracy {...}`, `correctness {value, right, judged}`, `window {days}`).
- Produces: `window.EvalNeed = { MARGINS, needFor(p, m), rows(score, m), headline(rows, perDay, m), html(score, m), create(el) -> { refresh() } }`.

- [ ] **Step 1: Write the failing test**

```js
// test/eval-need.test.mjs
// Outputs still needed (eval-need.js): how many more judged outputs each score needs before its 95% margin of
// error is inside the chosen margin. Figures are the design's, from the live scorecard of 2026-11-28.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
vm.runInContext(read('eval-need.js'), ctx)
const N = ctx.window.EvalNeed
const plain = v => JSON.parse(JSON.stringify(v))

const SCORE = {
  window: { days: 30 },
  precision: { value: 1, top: 17, bottom: 17 },
  recall: { value: 17 / 21, top: 17, bottom: 21 },
  accuracy: { value: 28 / 32, top: 28, bottom: 32 },
  correctness: { value: 4 / 12, right: 4, judged: 12 },
}

test('needFor: the normal approximation, and the rule of three at 0% or 100%', () => {
  assert.equal(N.needFor(4 / 12, 0.1), 86)
  assert.equal(N.needFor(17 / 21, 0.1), 60)
  assert.equal(N.needFor(28 / 32, 0.1), 43)
  assert.equal(N.needFor(1, 0.1), 30)
  assert.equal(N.needFor(0, 0.1), 30)
  assert.equal(N.needFor(1, 0.05), 60)
})

test('rows: have, need and how many more, per score, at plus or minus 10', () => {
  const r = plain(N.rows(SCORE, 0.1)).map(x => [x.label, x.have, x.need, x.more])
  assert.deepEqual(r, [
    ['Right first time', 12, 86, 74],
    ['Recall', 21, 60, 39],
    ['Precision', 17, 30, 13],
    ['Accuracy', 32, 43, 11],
  ])
})

test('a score with nothing judged yet needs the rule-of-three count and says so', () => {
  const none = { ...SCORE, correctness: { value: null, right: 0, judged: 0 } }
  const row = plain(N.rows(none, 0.1))[0]
  assert.equal(row.have, 0)
  assert.equal(row.need, 30)
  assert.equal(row.more, 30)
})

test('headline: the largest gap, and how long at the current pace', () => {
  const rows = N.rows(SCORE, 0.1)
  const h = plain(N.headline(rows, 12 / 30, 0.1))
  assert.equal(h.number, 74)
  assert.equal(h.why, 'For every score to be within ±10 points: about 6 months at the current pace (12 judged in 30 days).')
})

test('headline when every score is already inside the margin', () => {
  const rows = N.rows(SCORE, 0.5)
  const h = plain(N.headline(rows, 12 / 30, 0.5))
  assert.equal(h.number, 0)
  assert.equal(h.why, 'For every score to be within ±50 points: every number is already within that margin.')
})

test('headline with no judged outputs in 30 days says the pace is unknown', () => {
  const h = plain(N.headline(N.rows(SCORE, 0.1), 0, 0.1))
  assert.equal(h.why, 'For every score to be within ±10 points: nothing was judged in the last 30 days, so there is no pace to go by yet.')
})

test('html escapes nothing it did not make and carries the three margins', () => {
  const html = N.html(SCORE, 0.1)
  for (const m of ['±5', '±10', '±15']) assert.ok(html.includes(m))
  assert.match(html, /aria-pressed="true"[^>]*>±10</)
  assert.ok(html.includes('74'))
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/eval-need.test.mjs`
Expected: FAIL with `ENOENT` for `eval-need.js`.

- [ ] **Step 3: Write `public/eval-need.js`**

```js
// Outputs still needed, on the Evaluation page (the user, 2026-11-28: "monitor how many more outputs i need to
// measure its performance"). A score from a handful of outputs is a guess: 4 right of 12 could be anywhere from about
// 10% to 60%. This card says how many judged outputs each score needs before its 95% margin of error is within the
// margin chosen here (±5, ±10 or ±15 points), how many more that is, and how long that takes at the current pace.
//
// THE RULE: n = ceil(1.96² · p(1 − p) / m²), the normal approximation for a proportion. At p = 0 or p = 1 that
// formula says 0, which is wrong, so the rule of three takes over: n = ceil(3 / m).
// THE PACE: outputs judged right or wrong in the last 30 days (correctness.judged on the 30 day scorecard) / 30.
//
//   PURE: MARGINS, needFor(p, m), rows(score, m), headline(rows, perDay, m), html(score, m)
//   DOM:  EvalNeed.create(el) -> { refresh() }   reads GET /api/score?days=30
(() => {
  const MARGINS = Object.freeze([0.05, 0.1, 0.15])
  const KEY = 'eval.margin'
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const lab = m => `±${Math.round(m * 100)}`

  function needFor(p, m) {
    if (!(p > 0.001 && p < 0.999)) return Math.ceil(3 / m)
    return Math.ceil((1.96 * 1.96 * p * (1 - p)) / (m * m))
  }

  /** One row per score: the label, what it has, what it needs, how many more. */
  function rows(score, m) {
    const c = score?.correctness || {}
    const list = [
      { label: 'Right first time', p: c.value, have: Number(c.judged) || 0 },
      { label: 'Recall', p: score?.recall?.value, have: Number(score?.recall?.bottom) || 0 },
      { label: 'Precision', p: score?.precision?.value, have: Number(score?.precision?.bottom) || 0 },
      { label: 'Accuracy', p: score?.accuracy?.value, have: Number(score?.accuracy?.bottom) || 0 },
    ]
    return list.map(r => {
      const need = needFor(typeof r.p === 'number' ? r.p : 0, m)
      const more = Math.max(0, need - r.have)
      return { label: r.label, have: r.have, need, more, pct: Math.round(Math.min(1, r.have / need) * 100) }
    })
  }

  function headline(list, perDay, m) {
    const number = Math.max(0, ...list.map(r => r.more))
    const lead = `For every score to be within ${lab(m)} points: `
    if (!number) return { number, why: `${lead}every number is already within that margin.` }
    if (!(perDay > 0)) return { number, why: `${lead}nothing was judged in the last 30 days, so there is no pace to go by yet.` }
    const days = Math.ceil(number / perDay)
    const judged = Math.round(perDay * 30)
    const span = days < 45 ? `about ${days} days` : `about ${Math.round(days / 30.4)} months`
    return { number, why: `${lead}${span} at the current pace (${judged} judged in 30 days).` }
  }

  const CHECK = '<span class="ev-done" aria-label="enough"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>'
  const ring = pct => `<svg class="ev-ring" viewBox="0 0 20 20" aria-label="not enough yet"><circle cx="10" cy="10" r="8.2"/><circle class="ev-arc" cx="10" cy="10" r="8.2" stroke-dasharray="${((pct / 100) * 51.5).toFixed(1)} 60" transform="rotate(-90 10 10)"/></svg>`

  function html(score, m) {
    const list = rows(score, m)
    const perDay = (Number(score?.correctness?.judged) || 0) / 30
    const h = headline(list, perDay, m)
    const margins = MARGINS.map(x => `<button type="button" class="ev-margin" data-margin="${x}" aria-pressed="${x === m}">${lab(x)}</button>`).join('')
    const items = list.map(r => `<li class="ev-row">${r.more ? ring(r.pct) : CHECK}
        <span class="ev-name"><span>${esc(r.label)}</span><span class="ev-bar" aria-hidden="true"><span style="width:${r.pct}%"${r.more ? '' : ' class="full"'}></span></span></span>
        <span class="ev-count">${r.have}/${r.need} · ${r.more ? `${r.more} more` : 'enough'}</span></li>`).join('')
    return `<div class="ev-need-head"><span class="ev-need-title"><b>Outputs still needed</b><span>95% confidence · margin of error</span></span>
        <div class="ev-margins" role="group" aria-label="Margin of error">${margins}</div></div>
      <div class="ev-big"><span class="ev-num">${h.number}</span><span>more judged outputs</span></div>
      <p class="ev-why">${esc(h.why)}</p>
      <ol class="ev-rows">${items}</ol>`
  }

  function create(el) {
    let margin = 0.1
    try {
      const saved = Number(localStorage.getItem(KEY))
      if (MARGINS.includes(saved)) margin = saved
    } catch { /* storage blocked: keep ±10 */ }
    let score = null
    const paint = () => { if (score) el.innerHTML = html(score, margin) }
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-margin]')
      if (!b) return
      margin = Number(b.dataset.margin)
      try { localStorage.setItem(KEY, String(margin)) } catch { /* not remembered, still shown */ }
      paint()
    })
    async function refresh() {
      try {
        const r = await fetch('/api/score?days=30')
        if (!r.ok) throw new Error(String(r.status))
        score = await r.json()
        paint()
      } catch {
        if (!score) el.innerHTML = '<p class="ev-why">The scorecard could not be read. It tries again in a minute.</p>'
      }
    }
    return { refresh }
  }

  window.EvalNeed = { MARGINS, needFor, rows, headline, html, create }
})()
```

- [ ] **Step 4: Style it**

Append to `public/evaluation.css`:

```css
/* Outputs still needed: one card, a margin switch, the big number, then a row per score with a ring or a check. */
.ev-need { position: relative; border-radius: var(--radius-card); border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.ev-need-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 16px 18px; border-bottom: 1px solid var(--line); }
.ev-need-title { display: flex; flex-direction: column; gap: 2px; }
.ev-need-title b { font-weight: 600; font-size: 14.5px; }
.ev-need-title span { color: var(--muted); font: 12px var(--mono); }
.ev-margins { display: flex; gap: 4px; padding: 3px; border-radius: 10px; background: var(--inset); }
.ev-margin { height: 30px; min-width: 50px; padding: 0 10px; border: 0; border-radius: 8px; font: 12px var(--mono); background: transparent; color: var(--muted); cursor: pointer; }
.ev-margin[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: var(--shadow-sm); }
.ev-big { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; padding: 16px 18px 6px; color: var(--muted); }
.ev-num { font-size: 48px; font-weight: 600; letter-spacing: -.03em; line-height: 1; color: var(--ink); }
.ev-why { margin: 0; padding: 0 18px 12px; color: var(--muted); line-height: 1.5; }
.ev-rows { list-style: none; margin: 0 18px 16px; padding: 4px 14px; border-radius: 14px; border: 1px solid var(--line); background: var(--inset); }
.ev-row { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-items: center; gap: 12px; min-height: 48px; }
.ev-name { display: flex; flex-direction: column; gap: 6px; min-width: 0; font-weight: 500; }
.ev-bar { height: 4px; border-radius: 99px; background: var(--bar-lo); overflow: hidden; }
.ev-bar > span { display: block; height: 100%; border-radius: 99px; background: var(--accent); }
.ev-bar > span.full { background: var(--ink); }
.ev-count { font: 12px var(--mono); color: var(--muted); text-align: right; }
.ev-ring { width: 19px; height: 19px; fill: none; stroke-width: 1.6; }
.ev-ring circle { stroke: var(--line-dim); }
.ev-ring .ev-arc { stroke: var(--ink); stroke-linecap: round; }
.ev-done { width: 19px; height: 19px; border-radius: 50%; background: var(--ink); display: grid; place-items: center; }
.ev-done svg { width: 11px; height: 11px; fill: none; stroke: var(--surface); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
```

Add `<script src="eval-need.js"></script>` before `<script src="evaluation-page.js"></script>` in `public/index.html`, and `&& node --check public/eval-need.js` to `checkList` before the evaluation page entry.

- [ ] **Step 5: Run the tests**

Run: `node --test test/eval-need.test.mjs && npm run check && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add public/eval-need.js public/evaluation.css public/index.html package.json test/eval-need.test.mjs
git commit -m "Show how many more judged outputs each score needs on the Evaluation page"
```

---

### Task 5: Brief F1, time and token cards on the Agents page

**Files:**
- Create: `public/brief-view.js`, `public/brief-strip.js`, `public/brief.css`
- Modify: `public/agents-page.js:67-93` (mount) and `:168-170` (refresh calls)
- Modify: `public/index.html`, `package.json`
- Test: `test/brief-view.test.mjs`

**Interfaces:**
- Consumes: `ScoreView.tiles(score, beta)` (keys `precision`, `recall`, `f`, `accuracy`, `correctness`; each `{ number, fraction, empty }`), `TimeView.tiles(stats, unit)` (key `took`, `finished`), `TimeView.barModel(stats)` (`[{ height }]`), `TokenView.tiles(stats)` (keys `tokens`, `cost`, `perJob`, `cache`), `TokenView.barModel(stats, 'tokens')` (`[{ height }]`). All existing.
- Produces: `window.BriefView = { cards({ score, time, tokens }), html(cards) }` and `window.BriefStrip = { create(el) -> { refresh() } }`.

- [ ] **Step 1: Write the failing test**

```js
// test/brief-view.test.mjs
// The brief on the Agents page (brief-view.js): F1, time per job and tokens, each with a 30 day bar strip and a link
// to the Evaluation page, built from the same pure views the full strips use.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
for (const f of ['shell.js', 'app.js', 'score-view.js', 'time-view.js', 'token-view.js', 'brief-view.js']) vm.runInContext(read(f), ctx)
const B = ctx.window.BriefView
const plain = v => JSON.parse(JSON.stringify(v))

const SCORE = {
  window: { days: 30, from: '2026-10-29T00:00:00.000Z', stallDays: 7 },
  counts: { delivered: 17, slipped: 0, missed: 4, caught: 11 },
  lists: { slipped: [], missed: [] },
  precision: { value: 1, top: 17, bottom: 17 },
  recall: { value: 17 / 21, top: 17, bottom: 21 },
  accuracy: { value: 28 / 32, top: 28, bottom: 32 },
  f: { 1: { value: 0.894, beta: 1 }, 4: { value: 0.82, beta: 4 } },
  correctness: { value: 4 / 12, right: 4, judged: 12 },
  agents: [], inFlight: 3, builtAt: '2026-11-28T00:00:00.000Z',
}

test('three cards in order: F1, time per job, tokens', () => {
  const c = plain(B.cards({ score: SCORE, time: null, tokens: null }))
  assert.deepEqual(c.map(x => x.key), ['f1', 'time', 'tokens'])
  assert.equal(c[0].title, 'F1 score')
  assert.equal(c[0].value, '89%')
  assert.equal(c[0].sub, 'precision 100% · recall 81%')
  assert.equal(c[0].href, '#/evaluation')
})

test('a card with nothing to show yet says so and keeps its link', () => {
  const c = plain(B.cards({ score: null, time: null, tokens: null }))
  for (const card of c) {
    assert.equal(card.empty, true)
    assert.equal(card.href, '#/evaluation')
  }
})

test('html: one card per entry, an icon tile each, a bar strip, the link text, values escaped', () => {
  const html = B.html([{ key: 'f1', title: 'F1 <b>', value: '89%', sub: 's', foot: 'f', bars: [{ height: 50 }], href: '#/evaluation', link: 'Evaluation', icon: ['M1 1h2'], empty: false }])
  assert.ok(html.includes('F1 &lt;b&gt;'))
  assert.match(html, /class="bf-tile"/)
  assert.match(html, /class="bf-bars"/)
  assert.match(html, /href="#\/evaluation"/)
  assert.match(html, /data-glow/)
})

test('the Agents page shows the brief, not the three full strips', () => {
  const js = read('agents-page.js')
  assert.match(js, /BriefStrip\?*\.create\(/)
  assert.doesNotMatch(js, /ScoreStrip\?*\.create\(/)
  assert.doesNotMatch(js, /TimeStrip\?*\.create\(/)
  assert.doesNotMatch(js, /TokenStrip\?*\.create\(/)
  assert.match(js, /id="plBrief"/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/brief-view.test.mjs`
Expected: FAIL with `ENOENT` for `brief-view.js`.

- [ ] **Step 3: Write `public/brief-view.js`**

```js
// The brief on the Agents page (the user, 2026-11-28: "on the /agents still be able to show it, but not as much as
// inside the evaluation, i just wanna know the F1 score, time, and token consumption briefly there"). Three cards:
// F1 score, time per job, tokens. Each has an icon tile, its number, one muted line, a 30 day bar strip and a link
// to the Evaluation page, where the full numbers are. Built from the same pure views the full strips use
// (score-view.js, time-view.js, token-view.js), so the two pages can never disagree.
//
//   PURE: BriefView.cards({ score, time, tokens }) -> [{ key, title, value, sub, foot, bars, href, link, icon, empty }]
//         BriefView.html(cards) -> string
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  const HREF = '#/evaluation'
  const ICON = {
    f1: ['M4 19h16', 'M7 15l3.5-4 3 2.5L18 8'],
    time: ['M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z', 'M12 7.5V12l3 2'],
    tokens: ['M12 3.5 20 8v8l-8 4.5L4 16V8Z', 'M4 8l8 4.5L20 8', 'M12 12.5V20.5'],
  }
  const byKey = list => Object.fromEntries((list || []).map(t => [t.key, t]))

  function f1Card(score) {
    const base = { key: 'f1', title: 'F1 score', href: HREF, link: 'Evaluation', icon: ICON.f1, bars: [] }
    if (!score) return { ...base, value: '–', sub: 'No scorecard yet', foot: '', empty: true }
    const t = byKey(window.ScoreView.tiles(score, 1))
    const delivered = Number(score.counts?.delivered) || 0
    return { ...base, value: t.f.number, sub: `precision ${t.precision.number} · recall ${t.recall.number}`, foot: `${delivered} delivered in ${score.window?.days || 30} days`, empty: !!t.f.empty }
  }

  function timeCard(time) {
    const base = { key: 'time', title: 'Time per job', href: HREF, link: 'Pipeline time', icon: ICON.time }
    if (!time) return { ...base, value: '–', sub: 'No finished job yet', foot: '', bars: [], empty: true }
    const t = byKey(window.TimeView.tiles(time, 'auto')) // 'auto' is TimeView.UNITS' Auto switch
    return { ...base, value: t.took.number, sub: 'median', foot: `${t.finished.number} finished`, bars: window.TimeView.barModel(time), empty: !!t.took.empty }
  }

  function tokensCard(tokens) {
    const base = { key: 'tokens', title: 'Tokens', href: HREF, link: 'Pipeline tokens', icon: ICON.tokens }
    if (!tokens) return { ...base, value: '–', sub: 'No tokens yet', foot: '', bars: [], empty: true }
    const t = byKey(window.TokenView.tiles(tokens))
    const value = t.cost.empty ? t.tokens.number : String(t.cost.number).replace(/^about /, '')
    return { ...base, value, sub: `${t.tokens.number} · ${t.cache.number} cached`, foot: t.perJob.empty ? '' : `${t.perJob.number} a job`, bars: window.TokenView.barModel(tokens, 'tokens'), empty: !!t.tokens.empty }
  }

  const cards = ({ score, time, tokens } = {}) => [f1Card(score), timeCard(time), tokensCard(tokens)]

  const card = c => `<article class="bf-card${c.empty ? ' empty' : ''}" data-glow data-brief="${esc(c.key)}">
      <div class="bf-top">
        <span class="bf-tile" aria-hidden="true"><svg viewBox="0 0 24 24">${c.icon.map(d => `<path d="${esc(d)}"/>`).join('')}</svg></span>
        <span class="bf-words"><span class="bf-title">${esc(c.title)}</span><span class="bf-sub">${esc(c.sub)}</span></span>
        <span class="bf-value">${esc(c.value)}</span>
      </div>
      <div class="bf-foot">
        <div class="bf-bars" aria-hidden="true">${c.bars.map(b => `<span style="height:${Math.max(2, Number(b.height) || 0)}%"${Number(b.height) ? ' class="on"' : ''}></span>`).join('')}</div>
        <div class="bf-line"><span>${esc(c.foot)}</span><a href="${esc(c.href)}">${esc(c.link)}</a></div>
      </div>
    </article>`

  const html = list => list.map(card).join('')

  window.BriefView = { cards, html }
})()
```

- [ ] **Step 4: Write `public/brief-strip.js`**

```js
// The brief on the Agents page, the DOM half (brief-view.js is the pure half): reads the 30 day scorecard, Pipeline
// time and Pipeline tokens, and paints the three cards. agents-page.js calls refresh() whenever it re-reads the
// pipeline, as it did for the three full strips that moved to the Evaluation page.
//
//   BriefStrip.create(el) -> { refresh() }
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
    el.innerHTML = window.BriefView.html(window.BriefView.cards({}))
    async function refresh() {
      const [score, time, tokens] = await Promise.all([read('/api/score?days=30'), read('/api/time?days=30'), read('/api/tokens?days=30')])
      el.innerHTML = window.BriefView.html(window.BriefView.cards({ score, time, tokens }))
    }
    return { refresh }
  }
  window.BriefStrip = { create }
})()
```

- [ ] **Step 5: Write `public/brief.css`**

```css
/* The brief on the Agents page (brief-view.js): three cards in a row, one column under 720 px. */
.bf-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
@media (max-width: 720px) { .bf-row { grid-template-columns: minmax(0, 1fr); } }
.bf-card { position: relative; display: flex; flex-direction: column; border-radius: var(--radius-card); border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
.bf-card.empty .bf-value { color: var(--muted); }
.bf-top { display: flex; align-items: center; gap: 12px; padding: 14px 16px; }
.bf-tile { flex: none; width: 38px; height: 38px; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--line-hi); background: var(--surface-2); color: var(--ink); }
.bf-tile svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.bf-words { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.bf-title { font-weight: 600; font-size: 14.5px; }
.bf-sub { color: var(--muted); font: 12px var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bf-value { font-size: 26px; font-weight: 600; letter-spacing: -.02em; }
.bf-foot { border-top: 1px solid var(--line); padding: 12px 16px; display: flex; flex-direction: column; gap: 8px; }
.bf-bars { display: flex; align-items: flex-end; gap: 3px; height: 34px; }
.bf-bars span { flex: 1; min-height: 2px; border-radius: 2px; background: var(--bar-lo); }
.bf-bars span.on { background: var(--accent); }
.bf-line { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--muted); }
.bf-line a { color: var(--accent-text); text-decoration: none; }
.bf-line a:hover { text-decoration: underline; }
```

- [ ] **Step 6: Swap the strips for the brief in `public/agents-page.js`**

In `mount()`, replace the three lines

```html
        <div class="psc" id="plScore"></div>
        <div class="psc ptm" id="plTime"></div>
        <div class="psc ptk" id="plTokens"></div>
```

with

```html
        <section class="bf-row" id="plBrief"></section>
```

Replace the six lines that create `score`, `time` and `tokens` (and their comments) with:

```js
    // the brief above the diagram (brief-strip.js): F1, time per job and tokens; the full numbers are on Evaluation
    brief = window.BriefStrip?.create(section.querySelector('#plBrief')) || null
```

In `loadPipeline`, replace `score?.refresh()`, `time?.refresh()` and `tokens?.refresh()` with `brief?.refresh()`. Replace the `score`, `time`, `tokens` declarations at the top of the IIFE with one `let brief = null`. Search the file for any other use of `score`, `time` or `tokens` as these variables and remove it.

In `public/index.html`: add `<link rel="stylesheet" href="brief.css">` after `tokens.css`; add `<script src="brief-view.js"></script><script src="brief-strip.js"></script>` (two lines) after `<script src="token-strip.js"></script>`. In `checkList`, append `&& node --check public/brief-view.js && node --check public/brief-strip.js`.

- [ ] **Step 7: Run the tests**

Run: `node --test test/brief-view.test.mjs && npm run check && npm test`
Expected: PASS. If `test/score-view.test.mjs`, `test/time-view.test.mjs` or a token test asserts the strip's container is on the Agents page (`id="plScore"` and so on), change that assertion to the Evaluation page (`id="evScore"`, `evaluation-page.js`) and say so in the test comment.

- [ ] **Step 8: Commit**

```bash
git add public/brief-view.js public/brief-strip.js public/brief.css public/agents-page.js public/index.html package.json test/
git commit -m "Show brief F1, time and token cards on the Agents page instead of the full strips"
```

---

### Task 6: The selected ticket as a stepper

**Files:**
- Create: `public/flow-stepper.js`
- Modify: `public/agents-page.js` (`render()`, right after `panel.update(pipeline, selTicket, steps)`), `public/pipeline.css` (append), `public/index.html`, `package.json`
- Test: `test/flow-stepper.test.mjs`

**Interfaces:**
- Consumes: a ticket from `/api/pipeline` with `id`, `title`, `type` (when present) and `progress: [{ node, label, role, state: 'done' | 'skipped' | 'current' | 'upcoming', visits, status? }]` (built by `routeProgress` in `flow-route.mjs:233`).
- Produces: `window.FlowStepper = { steps(ticket), html(ticket), paint(panelEl, ticket) }`.

- [ ] **Step 1: Write the failing test**

```js
// test/flow-stepper.test.mjs
// The selected ticket as a stepper at the top of the Agents panel (flow-stepper.js): done steps get a filled check,
// the current one a spinner, the ones still to come a dashed circle, a skipped one a muted word.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const ctx = vm.createContext({ window: {} })
vm.runInContext(read('flow-stepper.js'), ctx)
const S = ctx.window.FlowStepper
const plain = v => JSON.parse(JSON.stringify(v))

const TICKET = {
  id: 'qa-gate', title: 'QA gate before every push', type: 'build',
  progress: [
    { node: 'request', label: 'Request', role: 'start', state: 'done', visits: 1 },
    { node: 'master', label: 'Master', role: 'coordinator', state: 'done', visits: 1 },
    { node: 'p1', label: 'Agent 1', role: 'producer', state: 'done', visits: 2 },
    { node: 'qa', label: 'QA', role: 'qa', state: 'done', visits: 1 },
    { node: 'human', label: 'Human', role: 'human', state: 'skipped', visits: 0 },
    { node: 'sec', label: 'Security', role: 'security', state: 'current', visits: 1, status: 'waiting' },
    { node: 'push', label: 'Push', role: 'push', state: 'upcoming', visits: 0 },
    { node: 'outcome', label: 'Output', role: 'end', state: 'upcoming', visits: 0 },
  ],
}

test('steps: one per progress entry, with its state and a short note', () => {
  const s = plain(S.steps(TICKET))
  assert.deepEqual(s.map(x => [x.name, x.state, x.note]), [
    ['Request', 'done', ''],
    ['Master', 'done', ''],
    ['Agent 1', 'done', '2 rounds'],
    ['QA', 'done', 'passed'],
    ['Human', 'skipped', 'skipped'],
    ['Security', 'current', 'waiting'],
    ['Push', 'upcoming', ''],
    ['Output', 'upcoming', ''],
  ])
})

test('no ticket or no progress: no stepper', () => {
  assert.equal(S.html(null), '')
  assert.equal(S.html({ id: 'x', progress: [] }), '')
})

test('html: the header card with the title, a check, a spinner and dashed circles, escaped', () => {
  const html = S.html({ ...TICKET, title: 'A <b> title' })
  assert.ok(html.includes('A &lt;b&gt; title'))
  assert.equal((html.match(/aria-label="done"/g) || []).length, 4)
  assert.equal((html.match(/aria-label="in progress"/g) || []).length, 1)
  assert.equal((html.match(/aria-label="not started"/g) || []).length, 2)
  assert.match(html, /class="fs-spin"/)
})

test('reduced motion stops the spinner', () => {
  assert.match(read('pipeline.css'), /prefers-reduced-motion: reduce\)[^}]*\{[^}]*\.fs-spin[^}]*animation:\s*none/s)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/flow-stepper.test.mjs`
Expected: FAIL with `ENOENT` for `flow-stepper.js`.

- [ ] **Step 3: Write `public/flow-stepper.js`**

```js
// The selected ticket as a stepper, at the top of the Agents page panel (the user, 2026-11-28, from a reference card:
// a header with an icon tile and the name, then each step with a filled check when done, a spinner while it runs and
// a dashed circle while it waits). The steps are the ticket's progress, the same list the diagram lights its path
// from (flow-route.mjs routeProgress), so the stepper and the diagram always agree.
//
//   PURE:  FlowStepper.steps(ticket) -> [{ name, state, note }]   html(ticket) -> string ('' with no ticket)
//   DOM:   FlowStepper.paint(panelEl, ticket)   puts the stepper first in the panel, or removes it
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

  const DONE = '<span class="fs-done" aria-label="done"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>'
  const SPIN = '<svg class="fs-spin" viewBox="0 0 20 20" aria-label="in progress"><circle cx="10" cy="10" r="8.2"/><path d="M10 1.8a8.2 8.2 0 0 1 8.2 8.2"/></svg>'
  const WAIT = '<svg class="fs-wait" viewBox="0 0 20 20" aria-label="not started"><circle cx="10" cy="10" r="8.2"/></svg>'
  const SKIP = '<svg class="fs-wait fs-skip" viewBox="0 0 20 20" aria-label="skipped"><circle cx="10" cy="10" r="8.2"/></svg>'
  const MARK = { done: DONE, current: SPIN, upcoming: WAIT, skipped: SKIP }
  const FLOW_ICON = '<path d="M6 4v11"/><path d="M8.5 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"/><path d="M20.5 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"/><path d="M18 8.5c0 4.5-6 4-10.5 8"/>'

  function html(ticket) {
    const list = steps(ticket)
    if (!list.length) return ''
    const sub = [ticket.type, list.find(s => s.state === 'current')?.name].filter(Boolean).join(' · ')
    const rows = list.map((s, i) => `<li class="fs-step s-${esc(s.state)}">${i < list.length - 1 ? '<span class="fs-line" aria-hidden="true"></span>' : ''}${MARK[s.state] || WAIT}<span class="fs-name">${esc(s.name)}</span><span class="fs-note">${esc(s.note)}</span></li>`).join('')
    return `<div class="fs-box" aria-label="Selected ticket">
        <div class="fs-head"><span class="fs-tile" aria-hidden="true"><svg viewBox="0 0 24 24">${FLOW_ICON}</svg></span>
          <span class="fs-words"><b>${esc(ticket.title || ticket.id)}</b><span>${esc(sub)}</span></span></div>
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
    if (old) old.replaceWith(box)
    else panelEl.prepend(box)
  }

  window.FlowStepper = { steps, html, paint }
})()
```

- [ ] **Step 4: Paint it on every render**

In `public/agents-page.js`, `render()`, right after `panel.update(pipeline, selTicket, steps)`:

```js
    window.FlowStepper?.paint(document.getElementById('plPanel'), ticket) // the selected ticket as a stepper (flow-stepper.js)
```

Check `public/pipeline-panel.js`: if its `update` replaces the panel element's whole `innerHTML`, the stepper is removed and painted again each render, which is fine. If it keeps a child it owns, `prepend` puts the stepper above it.

Append to `public/pipeline.css`:

```css
/* ─── the selected ticket as a stepper (flow-stepper.js), first in the panel ─── */
.fs-box { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.fs-head { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 14px; border: 1px solid var(--line-hi); background: var(--surface-2); }
.fs-tile { flex: none; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--line-hi); background: var(--surface); color: var(--ink); }
.fs-tile svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.fs-words { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.fs-words b { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fs-words span { color: var(--muted); font: 11.5px var(--mono); }
.fs-steps { list-style: none; margin: 0; padding: 6px 12px; border-radius: 14px; border: 1px solid var(--line); background: var(--surface); }
.fs-step { position: relative; display: flex; align-items: center; gap: 12px; min-height: 40px; }
.fs-line { position: absolute; left: 9px; top: 29px; height: 22px; border-left: 1px solid var(--line-dim); }
.fs-name { flex: 1; font-weight: 500; }
.fs-step.s-upcoming .fs-name, .fs-step.s-skipped .fs-name { color: var(--muted); }
.fs-note { font: 11.5px var(--mono); color: var(--muted); }
.fs-done { width: 19px; height: 19px; border-radius: 50%; background: var(--ink); display: grid; place-items: center; flex: none; }
.fs-done svg { width: 11px; height: 11px; fill: none; stroke: var(--surface); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
.fs-spin, .fs-wait { width: 19px; height: 19px; flex: none; fill: none; }
.fs-spin circle { stroke: var(--line-dim); stroke-width: 1.6; }
.fs-spin path { stroke: var(--ink); stroke-width: 1.6; stroke-linecap: round; }
.fs-spin { animation: fs-turn 1s linear infinite; }
@keyframes fs-turn { to { transform: rotate(360deg); } }
.fs-wait circle { stroke: var(--muted); stroke-width: 1.4; stroke-dasharray: 2.6 2.6; }
.fs-skip { opacity: .5; }
@media (prefers-reduced-motion: reduce) { .fs-spin { animation: none; } }
```

Add `<script src="flow-stepper.js"></script>` before `<script src="pipeline-panel.js"></script>` in `public/index.html`; add `&& node --check public/flow-stepper.js` to `checkList` before `node --check public/pipeline-panel.js`.

- [ ] **Step 5: Run the tests**

Run: `node --test test/flow-stepper.test.mjs && npm run check && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add public/flow-stepper.js public/agents-page.js public/pipeline.css public/index.html package.json test/flow-stepper.test.mjs
git commit -m "Show the selected ticket as a stepper at the top of the Agents panel"
```

---

### Task 7: Restyle the Agents page pieces and add the cursor spotlight

**Files:**
- Create: `public/glow.js`
- Modify: `public/pipeline.css` (nodes, chips, panel ticket rows), `public/human.css` (Human review card), `public/shell.css` (the rail's active link only: fill and colour, no layout), `public/index.html`, `package.json`
- Test: `test/glow.test.mjs`

**Interfaces:**
- Consumes: `[data-glow]` attributes from Tasks 4 and 5.
- Produces: `window.Glow = { start(root) }`; CSS reads `--gx`, `--gy` on `[data-glow]` elements and `.glowing` while the pointer is over one.

- [ ] **Step 1: Write the failing test**

```js
// test/glow.test.mjs
// The cursor spotlight (glow.js): one delegated listener, coordinates as CSS variables, off for reduced motion,
// and the restyle using tokens only.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')

test('glow.js listens once on the document and writes --gx and --gy', () => {
  const js = read('glow.js')
  assert.match(js, /addEventListener\('pointermove'/)
  assert.match(js, /--gx/)
  assert.match(js, /--gy/)
  assert.match(js, /prefers-reduced-motion: reduce/)
})

test('the spotlight is drawn from tokens, and nothing in the restyled sheets is a raw hex colour', () => {
  const css = read('styles.css')
  assert.match(css, /\[data-glow\]\.glowing::before[^}]*var\(--spot\)/s)
  for (const f of ['pipeline.css', 'human.css', 'brief.css', 'evaluation.css']) {
    assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b/, `${f} has a raw hex colour`)
  }
})

test('nodes get the card radius and an icon tile in their head', () => {
  const css = read('pipeline.css')
  assert.match(css, /\.pl-node\s*\{[^}]*border-radius:\s*12px/)
  assert.match(css, /\.pl-node-tile\s*\{/)
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test test/glow.test.mjs`
Expected: FAIL with `ENOENT` for `glow.js`.

- [ ] **Step 3: Write `public/glow.js`**

```js
// The cursor spotlight on cards (the approved redesign: a soft accent light that follows the pointer over a card and
// a brighter ring at its edge). ONE delegated pointermove on the document; the card under the pointer gets its
// position as --gx and --gy and the class glowing, and styles.css draws the light from the --spot and --glow tokens.
// Off entirely for prefers-reduced-motion: reduce, and on touch (no hover there).
//
//   Glow.start(root = document)   called once by this file
(() => {
  function start(root) {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    let lit = null
    const clear = () => { lit?.classList.remove('glowing'); lit = null }
    root.addEventListener('pointermove', e => {
      if (calm?.matches || e.pointerType === 'touch') return clear()
      const card = e.target.closest?.('[data-glow]')
      if (card !== lit) clear()
      if (!card) return
      const r = card.getBoundingClientRect()
      card.style.setProperty('--gx', `${Math.round(e.clientX - r.left)}px`)
      card.style.setProperty('--gy', `${Math.round(e.clientY - r.top)}px`)
      card.classList.add('glowing')
      lit = card
    }, { passive: true })
    root.addEventListener('pointerleave', clear)
  }
  window.Glow = { start }
  if (window.document) start(window.document)
})()
```

Append to `public/styles.css`:

```css
/* The cursor spotlight (glow.js): a soft light under the pointer and a brighter ring at the card edge. */
[data-glow] { position: relative; isolation: isolate; }
[data-glow].glowing::before {
  content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none; border-radius: inherit;
  background: radial-gradient(360px circle at var(--gx) var(--gy), var(--spot), transparent 65%);
}
[data-glow].glowing { border-color: color-mix(in srgb, var(--glow) 55%, var(--line)); }
```

Add `<script src="glow.js"></script>` at the end of the script list in `public/index.html`; add `&& node --check public/glow.js` at the end of `checkList`.

- [ ] **Step 4: Restyle the nodes, chips, panel and Human review**

The layout maths is untouched; this is CSS plus one span in the node head. In `public/pipeline.css`:

```css
.pl-node {
  position: absolute; display: flex; flex-direction: column;
  background: var(--surface); border: 1px solid var(--line); border-radius: 12px;
  overflow: hidden; cursor: pointer;
  transition: border-color .15s ease, opacity .15s ease, box-shadow .15s ease;
}
.pl-node.n-start, .pl-node.n-step, .pl-node.n-end { background: var(--surface-2); }
.pl-node:hover { border-color: var(--line-hi); }
.pl-node.sel { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.pl-node-tile {
  flex: none; width: 22px; height: 22px; display: grid; place-items: center;
  border-radius: 7px; border: 1px solid var(--line-hi); background: var(--surface-2); color: var(--ink);
}
.pl-node-tile svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.pl-line { stroke: var(--line-dim); }
.pl-edge.on .pl-line { stroke: var(--accent); }
.pl-edge.on .pl-head { fill: var(--accent); }
```

(Keep the existing selectors for `.has-path` dimming, `.k-skip`, the label halo and the chip states; change only the colour tokens they use where they referenced the old accent.) In `public/pipeline-view.js`, where the node head HTML is built (search `pl-node-head`), insert as the head's first child:

```js
`<span class="pl-node-tile" aria-hidden="true"><svg viewBox="0 0 24 24">${ROLE_ICON[n.role] || ROLE_ICON.step}</svg></span>`
```

with this table at the top of the IIFE (paths reuse the rail's icons so the page reads as one set):

```js
  // One small icon per box role, in a tile at the start of its head (the approved redesign). Paths are the rail's own.
  const ROLE_ICON = {
    request: '<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/>',
    coordinator: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/>',
    planner: '<path d="M5 5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0-2 2Z"/><path d="M9 7.5h6M9 11h4"/>',
    producer: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V11"/><path d="M8.5 13.5h7"/>',
    qa: '<circle cx="12" cy="12" r="8.5"/><path d="m8.4 12.3 2.5 2.5 4.8-5.2"/>',
    security: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8.3 7.5 9.5 4.3-1.2 7.5-5 7.5-9.5V6Z"/>',
    human: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>',
    senior: '<path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9Z"/>',
    chat: '<path d="M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5Z"/>',
    push: '<path d="M12 20V5"/><path d="m6 11 6-6 6 6"/>',
    outcome: '<path d="M3.5 4.5h17v4h-17Z"/><path d="M5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8.5"/>',
    step: '<circle cx="12" cy="12" r="3"/>',
  }
```

These are the roles `pipeline.mjs` builds (lines 176 to 199): request, coordinator, planner, producer, qa, security, senior, chat, human, push, outcome. A role not in the table falls back to `step`. In `public/human.css`, give the Human review container the card look: `border-radius: var(--radius-card); border: 1px solid var(--line); background: var(--surface);` and its tabs the segmented look of `.ev-margins` (an `--inset` track, the pressed tab on `--surface`). In `public/shell.css`, change only the active rail link: `background: var(--accent-soft); color: var(--ink);` (no size, position or order changes).

- [ ] **Step 5: Run the tests and look at it**

Run: `node --test test/glow.test.mjs && npm run check && npm test`
Expected: PASS. Then open the Agents page in both themes and compare side by side with `Main.dc.html` and `MainLight.dc.html`: the same boxes in the same places, icon tiles in the heads, the selected path in the accent, cards with the spotlight.

- [ ] **Step 6: Commit**

```bash
git add public/glow.js public/styles.css public/pipeline.css public/pipeline-view.js public/human.css public/shell.css public/index.html package.json test/glow.test.mjs
git commit -m "Restyle the Agents page nodes, panel and Human review and add the card spotlight"
```

---

### Task 8: Check it in a real browser, in both themes, at desktop and phone width

**Files:** none changed unless a defect is found (then fix it in the file at fault, with a test, in its own commit).

- [ ] **Step 1: Start a server from the worktree on a free port**

The live dashboard runs on 127.0.0.1:4317 from the main checkout under `tools/keep-alive.cmd`; never stop it. In the worktree, copy `config.json` from the main checkout if it is missing (it is gitignored), set its `port` to `4327`, and run `node server.mjs`. Confirm `curl -s http://127.0.0.1:4327/api/projects` answers.

- [ ] **Step 2: Screenshots**

With Playwright, at 1920×1200 and at 390×844, in light and in dark (toggle with the rail's Theme button, or set `localStorage['theme']` to `light` or `dark` in a try/catch and reload), capture `#/agents` and `#/evaluation`. Save under `.playwright-mcp/`. Check each:
- Agents: three brief cards in a row (one column at 390 px); the diagram has NO horizontal scrollbar at either width and every box is visible; clicking a ticket in the panel shows the stepper; the Human review box sits under the diagram and shrinks with it.
- Evaluation: the flask in the rail is lit; Outputs still needed shows the big number and four rows; the ±5, ±10 and ±15 buttons change the numbers; the three full strips follow.
- No horizontal page scroll at 390 px (`document.documentElement.scrollWidth <= 390`).
- The browser console has no errors.

- [ ] **Step 3: Full suite**

Run: `npm run check && npm test`
Expected: PASS, with the test count higher than on main by the new files.

- [ ] **Step 4: Stop the worktree server**

Stop only the `node server.mjs` started in Step 1 (by its own PID). Never touch the process on 4317.
