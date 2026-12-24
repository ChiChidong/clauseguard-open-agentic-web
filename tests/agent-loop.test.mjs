import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OpenAgenticRuntime } from '../runtime/agent-runtime.js';
import { readChatCompletion, checkArguments } from '../runtime/agent-loop.js';
import { createSiteActions } from '../site-actions.js';

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const manifest = read('agent-manifest.json');
const network = read('clauseguard.network.json');
const KEY = 'test-key-not-real';
const EMAIL = 'someone@example.com';
const contract = `Contact: ${EMAIL}\nContractor accepts unlimited liability.\nPayment is Net 60.`;

const say = (content) => Response.json({ choices: [{ message: { content } }] });
const call = (name, args) => Response.json({
  choices: [{ message: { content: null, tool_calls: [{ id: `c_${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }]
});

/** Build a runtime whose model is a script: one reply per request. */
function setup(replies, { approve = true, net = network } = {}) {
  const requests = [];
  const exported = [];
  const siteActions = createSiteActions({
    slyDataStore: {},
    onWriteConfirm: async () => approve,
    onExported: (file) => exported.push(file)
  });
  const runtime = new OpenAgenticRuntime({
    manifest, network: net, links: read('links.json'), siteActions, slyDataStore: {},
    requestPeerConsent: async () => false,
    fetchImpl: async (url, init) => {
      requests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      return replies[Math.min(requests.length, replies.length) - 1]();
    }
  });
  const run = (extra = {}) => runtime.runAudit({
    request: 'Audit this contract.', documentText: contract,
    byokConfig: { enabled: true, baseUrl: 'https://router.example/v1', model: 'demo-model', apiKey: KEY }, ...extra
  });
  return { requests, exported, run };
}

const agent = (name) => network.tools.find((a) => a.name === name);

test('agents run on the instructions and tools in the published network', async () => {
  const { requests, run } = setup([
    () => call('risk_clause_scanner', { redacted_text: 'unlimited liability', request: 'extra field' }),
    () => call('website_scan_clauses', { redacted_text: 'Contractor accepts unlimited liability.' }),
    () => say('One risky clause.'),
    () => say('Here is the report.')
  ]);
  const res = await run();
  assert.equal(res.negotiationEmail, 'Here is the report.');
  assert.equal(requests.length, 4);
  assert.equal(requests[0].url, 'https://router.example/v1/chat/completions');
  assert.equal(requests[0].body.messages[0].content, agent('clause_concierge').instructions);
  assert.equal(requests[1].body.messages[0].content, agent('risk_clause_scanner').instructions);
  assert.deepEqual(requests[0].body.tools.map((t) => t.function.name), ['privacy_redactor', 'risk_clause_scanner', 'negotiation_drafter']);
  assert.match(requests[2].body.messages.at(-1).content, /UNLIMITED_LIABILITY/);
});

test('detected PII and the key never enter a request body', async () => {
  const { requests, run } = setup([() => say('Done.')]);
  await run();
  const body = JSON.stringify(requests[0].body);
  assert.ok(!body.includes(EMAIL));
  assert.ok(body.includes('[REDACTED_EMAIL]'));
  assert.ok(!body.includes(KEY));
  assert.equal(requests[0].headers.Authorization, `Bearer ${KEY}`);
});

test('an export the visitor declines does not run', async () => {
  const replies = [
    () => call('negotiation_drafter', { findings_summary: 'x' }),
    () => call('website_export_redline', { filename: 'report.md', markdown_content: 'long enough text' }),
    () => say('Not saved.'),
    () => say('The visitor declined.')
  ];
  const declined = setup(replies, { approve: false });
  await declined.run();
  assert.equal(declined.exported.length, 0);
  assert.match(declined.requests[2].body.messages.at(-1).content, /declined/i);
  const approved = setup(replies, { approve: true });
  await approved.run();
  assert.equal(approved.exported.length, 1);
});

test('an agent cannot call a tool it does not list, or send bad arguments', async () => {
  const { requests, exported, run } = setup([
    () => call('website_export_redline', { filename: 'a.md', markdown_content: 'long enough text' }),
    () => call('risk_clause_scanner', {}),
    () => say('Stopped.')
  ]);
  await run();
  assert.equal(exported.length, 0);
  assert.match(requests[1].body.messages.at(-1).content, /not available to this agent/);
  assert.match(requests[2].body.messages.at(-1).content, /Missing required argument/);
  assert.match(checkArguments({ properties: { a: { type: 'string' } } }, { a: 1 }), /must be a string/);
});

test('a model that never finishes is stopped', async () => {
  const { requests, run } = setup([() => call('risk_clause_scanner', {})]);
  await assert.rejects(run(), /limit of 10 steps/);
  assert.equal(requests.length, 10);
});

test('nested agents share one model-call budget', async () => {
  const net = structuredClone(network);
  net.max_steps = 30;
  const { requests, run } = setup([() => call('risk_clause_scanner', {})], { net });
  await assert.rejects(run(), /limit of 24 model calls/);
  assert.equal(requests.length, 24);
});

test('router errors and empty answers stop the run instead of showing template text', async () => {
  await assert.rejects(setup([() => new Response('bad key', { status: 401 })]).run(), /HTTP 401/);
  await assert.rejects(setup([() => say('')]).run(), /empty answer/);
});

test('streamed text and tool calls are joined across chunks', async () => {
  const events = [
    { choices: [{ delta: { content: 'Hel' } }] },
    { choices: [{ delta: { content: 'lo' } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'scan', arguments: '{"a":' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"b"}' } }] } }] }
  ];
  const bytes = new TextEncoder().encode(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('') + 'data: [DONE]\n\n');
  const stream = new ReadableStream({
    start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); }
  });
  const seen = [];
  const out = await readChatCompletion(new Response(stream, { headers: { 'content-type': 'text/event-stream' } }), (t) => seen.push(t));
  assert.equal(out.content, 'Hello');
  assert.deepEqual(seen, ['Hel', 'Hello']);
  assert.equal(out.toolCalls[0].function.arguments, '{"a":"b"}');
});

test('local mode calls no model', async () => {
  const { requests, run } = setup([() => say('unused')]);
  const res = await run({ byokConfig: { enabled: false } });
  assert.equal(requests.length, 0);
  assert.equal(res.inferenceModeUsed, 'Local rules (no AI model)');
});
