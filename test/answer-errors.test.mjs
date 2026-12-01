// A refused answer popped a system dialog with the server's raw wording ("node n1: answer must be yes, no or null").
// Now it is a short plain message under the answer that says what to do next, and what was typed stays in the box.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const read = f => fs.readFileSync(path.join(HERE, '..', 'public', f), 'utf8')
const window = {}
for (const f of ['shell.js', 'terms.js', 'flow-route.js', 'flow-board.js']) vm.runInNewContext(read(f), { window })
const { answerProblem } = window.FlowBoard

test('a refusal from a server still on older code says to restart the app, never the raw wording', () => {
  const m = answerProblem('node n1: answer must be yes, no or null')
  assert.match(m, /wasn't saved/)
  assert.match(m, /Restart Agent Orchestration, then send it again/)
  assert.doesNotMatch(m, /node n1|null/)
})

test('a server that did not answer says to check the app is running', () => {
  assert.match(answerProblem('Failed to fetch'), /didn't respond\. Check Agent Orchestration is running, then try again/)
})

test('anything else is a plain message with a next step, never the raw text', () => {
  const m = answerProblem('No flow ask-123 (node n9)')
  assert.match(m, /wasn't saved\. Try again, and if it keeps failing, restart Agent Orchestration/)
  assert.doesNotMatch(m, /ask-123|n9/)
})

test('the answer path shows it under the controls that sent it, not in a dialog, and Human review keeps the typed text', () => {
  const flows = read('flows.js')
  const answer = flows.slice(flows.indexOf('async function answer('), flows.indexOf('async function deliver('))
  assert.doesNotMatch(answer, /alert\(/)
  assert.match(answer, /showAnswerProblem\(where, res\.error\)/)
  assert.match(flows, /p\.className = 'fl-answer-error'/)
  assert.match(flows, /p\.setAttribute\('role', 'alert'\)/)
  const hr = read('human-review.js')
  assert.match(hr, /window\.FlowsView\?\.answer\(flowId, b\.dataset\.node, b\.dataset\.answer, b\.closest\('\.hr-acts'\)\)/)
  assert.match(hr, /window\.FlowsView\?\.answer\(form\.closest\('\[data-flow\]'\)\?\.dataset\.flow, form\.dataset\.text, value, form\.closest\('\.hr-acts'\)\)/)
  assert.match(hr, /if \(ok\) refresh\(\)/, 'a refused answer leaves the box as it was, the text in it')
})
