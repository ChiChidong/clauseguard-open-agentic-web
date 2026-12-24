import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifestAndNetwork, derivePeerManifestUrl, OpenAgenticRuntime } from '../runtime/agent-runtime.js';
import { createSiteActions } from '../site-actions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'agent-manifest.json'), 'utf8'));
const network = JSON.parse(fs.readFileSync(path.join(root, 'clauseguard.network.json'), 'utf8'));
const links = JSON.parse(fs.readFileSync(path.join(root, 'links.json'), 'utf8'));
const headersFile = fs.readFileSync(path.join(root, '_headers'), 'utf8');

console.log('Running ClauseGuard Open Agentic Web MVP Profile 0.3 Conformance Tests...');

// Test 1: Manifest & Declarative Network Validation (Tenet 1)
const validation = validateManifestAndNetwork(manifest, network);
assert.equal(validation.valid, true, 'Manifest + network must pass validation: ' + validation.errors.join(', '));
assert.equal(manifest.networks[0].name, 'clauseguard_auditor');
assert.equal(manifest.networks[0].front_man, 'clause_concierge');
assert.equal(network.tools.length, 4, 'Must define 4 specialized agents');
console.log('  [PASS] Tenet 1: agent-manifest.json & clauseguard.network.json valid');

// Test 2: Peer-Link Map & URL Derivation (§3.2 & §3.3)
assert.equal(links.version, 1);
assert.ok(links.networks.clauseguard_auditor.plainly_peer.startsWith('https://'));
const derived = derivePeerManifestUrl('https://sainath998.github.io/plainly-agent/plainly_document_helper');
assert.equal(derived.manifestUrl, 'https://sainath998.github.io/plainly-agent/agent-manifest.json');
assert.equal(derived.requestedNetworkName, 'plainly_document_helper');
assert.throws(() => derivePeerManifestUrl('http://insecure.example/net'), /HTTPS/);
console.log('  [PASS] Tenet 2 (§3.2): Peer manifest URL resolution & HTTPS enforcement');

// Test 3: CORS headers present for static cross-origin hosting (§3.4)
assert.match(headersFile, /Access-Control-Allow-Origin:\s*\*/);
assert.match(headersFile, /\/agent-manifest\.json/);
console.log('  [PASS] Tenet 2 (§3.4): Cross-origin CORS _headers verified');

// Test 4: In-Browser Multi-Agent Execution + Local PII sly_data Isolation (§5)
const slyDataStore = {};
let consentCalled = false;
let writeConfirmCalled = false;
const siteActions = createSiteActions({
  slyDataStore,
  onWriteConfirm: async () => { writeConfirmCalled = true; return true; },
  onExported: () => {}
});

const runtime = new OpenAgenticRuntime({
  manifest,
  network,
  links,
  siteActions,
  slyDataStore,
  requestPeerConsent: async () => { consentCalled = true; return false; }
});

const sampleContract = `
Contact: alex.kim@example.com | Phone: 010-0000-0000 | Account: 000-000-000000.
1. Contractor accepts unlimited liability and shall indemnify and hold harmless Client against any claims.
2. All intellectual property including pre-existing tools becomes exclusive property of Client.
3. Payment shall be made Net 60 from invoice approval.
4. This subscription shall automatically renew unless cancelled 60 days prior.
`;

const result = await runtime.runAudit({
  request: 'Audit this freelance contract and draft a polite revision email.',
  documentText: sampleContract,
  tone: 'collaborative',
  byokConfig: { enabled: false }
});

assert.equal(result.redaction.redacted_count, 3, 'Must redact email, phone, and bank account');
assert.ok(!result.redaction.redacted_text.includes('alex.kim@example.com'), 'Email must not remain in redacted text');
assert.ok(slyDataStore.user_email.includes('alex.kim@example.com'), 'Raw PII must stay locally in sly_data');
assert.ok(result.redaction.redacted_text.includes('[REDACTED_PHONE]') && !result.redaction.redacted_text.includes('010-0000-0000'), 'Phone must be redacted');
assert.ok(result.scan.finding_count >= 4, 'Must detect at least 4 high/medium risks');
assert.ok(result.scan.risk_score >= 70, 'Sample trap contract must score High Risk');
assert.equal(result.trace.length, 5, 'Must record full 5-step bounded execution trace across 4 agents');
console.log(`  [PASS] Tenet 2/3: Multi-agent audit passed (redacted=${result.redaction.redacted_count}, risks=${result.scan.finding_count}, score=${result.scan.risk_score}/100)`);

// Test 5: Write Action Confirmation Gate (§3.1)
const exportRes = await siteActions.website_export_redline.handler({
  filename: 'clauseguard-redline.md',
  markdown_content: result.negotiationEmail
});
assert.equal(writeConfirmCalled, true, 'Write action MUST ask visitor confirmation');
assert.equal(exportRes.ok, true);
console.log('  [PASS] Tenet 2 (§3.1): Write action visitor confirmation gate verified');

// Test 6: Peer Consent Fail-Closed Check (§3.2 & §5)
const peerRes = await runtime.loadPeerNetwork('https://sainath998.github.io/plainly-agent/plainly_document_helper');
assert.equal(consentCalled, true, 'Peer contact MUST prompt explicit consent');
assert.equal(peerRes.ok, false);
assert.equal(peerRes.blockedBy, 'visitor_consent');
console.log('  [PASS] Tenet 2 (§5): Peer origin consent fail-closed verified');

// Test 7: Missing BYOK Key Must Stop Call (§4)
await assert.rejects(
  () => runtime.runAudit({
    request: 'Audit',
    documentText: sampleContract,
    byokConfig: { enabled: true, baseUrl: 'https://api.otari.ai/api/v1', model: 'gpt-4o-mini', apiKey: '' }
  }),
  /BYOK mode enabled without/
);
console.log('  [PASS] Tenet 3 (§4): Missing BYOK key halts inference cleanly');

console.log('\nALL 7 OPEN AGENTIC WEB MVP PROFILE 0.3 CONFORMANCE TESTS PASSED!');
