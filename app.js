import { OpenAgenticRuntime, validateManifestAndNetwork } from './runtime/agent-runtime.js';
import { createSiteActions } from './site-actions.js';

const SAMPLES = {
  freelance: `FREELANCE SOFTWARE DEVELOPMENT AGREEMENT
Contractor: Alex Kim (alex.kim@example.com | 010-0000-0000 | Bank: 000-000-000000)

1. LIABILITY & INDEMNIFICATION: Contractor accepts unlimited liability and shall indemnify and hold harmless Client against any claims, damages, or losses arising from the project without cap.
2. INTELLECTUAL PROPERTY: All intellectual property including pre-existing tools, templates, and prior utilities used during the engagement shall be assigned worldwide and perpetually to Client.
3. PAYMENT: Client shall pay approved invoices Net 60 following final acceptance on a pay-when-paid basis.
4. TERMINATION & NON-COMPETE: Client may terminate at any time without cause or compensation. Contractor agrees to a 24-month non-compete and shall not work for any competitor in the software industry.`,

  saas: `ENTERPRISE SAAS SUBSCRIPTION TERMS
Account Contact: billing@example.com | Phone: 415-555-0100

1. AUTO-RENEWAL: This annual subscription shall automatically renew for successive 12-month periods unless Customer delivers written cancellation notice at least 60 days prior to the renewal date.
2. UNILATERAL CHANGES: Vendor reserves the right of unilateral modification of pricing and service limits at any time.
3. DISPUTES: All disputes are subject to binding arbitration with a class action waiver under the exclusive jurisdiction of Delaware.`,

  korean: `프리랜서 AI 웹 개발 용역 계약서
수급인 연락처: contractor@example.com / 010-0000-0000 / 계좌: 000-000-000000

제5조(손해배상) 수급인은 본 용역과 관련하여 발생하는 일체의 손해를 배상하며 책임 한도 없이 전액 부담한다.
제7조(지식재산권) 수급인이 개발한 결과물 및 사전 보유 기술을 포함한 모든 지식재산권은 발주처에 영구 귀속된다.
제9조(대금지급) 용역 대금은 발주처 최종 검수 완료 후 60일 이내 지급한다.
제11조(해지 및 경업금지) 발주처는 사전 통보 없이 계약을 일방적으로 해지할 수 있으며, 수급인은 계약 종료 후 2년간 경업 금지 의무를 진다.`
};

const STORAGE_KEY = 'clauseguard_byok_profile_v1';
const slyDataStore = {};
let runtime = null;
let siteActions = null;
let lastAuditResult = null;

/** Escape text before it goes into innerHTML: contracts, peer manifests and model output are untrusted. */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const DISCLAIMER = 'Not legal advice. ClauseGuard flags wording for you to review and can miss or misread clauses. Ask a qualified lawyer before you sign or rely on this.';

/** Clear results so an old report never sits next to a new contract. */
function clearResults(message) {
  lastAuditResult = null;
  document.getElementById('btnExportRedline').disabled = true;
  for (const id of ['outRiskScore', 'outRedacted', 'outMode']) document.getElementById(id).textContent = '—';
  document.getElementById('findingsList').innerHTML = '';
  document.getElementById('traceList').innerHTML = '';
  document.getElementById('slyDataView').textContent = '';
  document.getElementById('emailOutput').textContent = message;
}

// Modal Promise Helper (used for both §3.1 write actions and §3.2 peer origin consent)
function askModal({ title, description, detailsHtml, approveLabel = 'Approve' }) {
  return new Promise((resolve) => {
    const backdrop = document.getElementById('consentModal');
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalDesc').textContent = description;
    document.getElementById('modalDetails').innerHTML = detailsHtml;
    const btnOk = document.getElementById('modalApprove');
    const btnNo = document.getElementById('modalDecline');
    btnOk.textContent = approveLabel;
    backdrop.classList.add('open');

    const cleanup = (val) => {
      backdrop.classList.remove('open');
      btnOk.onclick = null;
      btnNo.onclick = null;
      resolve(val);
    };
    btnOk.onclick = () => cleanup(true);
    btnNo.onclick = () => cleanup(false);
  });
}

function loadByokProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved) {
      document.getElementById('byokToggle').checked = !!saved.enabled;
      if (saved.baseUrl) document.getElementById('byokUrl').value = saved.baseUrl;
      if (saved.model) document.getElementById('byokModel').value = saved.model;
      if (saved.apiKey) document.getElementById('byokKey').value = saved.apiKey;
    }
  } catch {}
  updateByokBadge();
}

function getByokConfig() {
  return {
    enabled: document.getElementById('byokToggle').checked,
    baseUrl: document.getElementById('byokUrl').value.trim(),
    model: document.getElementById('byokModel').value.trim(),
    apiKey: document.getElementById('byokKey').value.trim()
  };
}

function updateByokBadge() {
  const cfg = getByokConfig();
  const el = document.getElementById('byokStatus');
  if (cfg.enabled) {
    el.textContent = cfg.apiKey ? `AI agents on (${cfg.model})` : 'Add an API key';
    el.className = 'pill green';
  } else {
    el.textContent = 'Local rules (no AI model)';
    el.className = 'pill';
  }
}

function renderAuditResult(res) {
  lastAuditResult = res;
  document.getElementById('btnExportRedline').disabled = false;

  const riskEl = document.getElementById('outRiskScore');
  riskEl.textContent = `${res.scan.risk_score} / 100 (${res.scan.risk_level})`;
  riskEl.style.color = res.scan.risk_score >= 60 ? 'var(--rose)' : res.scan.risk_score >= 25 ? 'var(--amber)' : 'var(--emerald)';
  document.getElementById('outRedacted').textContent = `${res.redaction.redacted_count}`;
  document.getElementById('outMode').textContent = res.inferenceModeUsed;

  const slyKeys = Object.keys(slyDataStore).filter(k => k !== 'redacted_document_hash');
  document.getElementById('slyDataView').innerHTML =
    `<strong>Private values (sly_data):</strong> ` +
    (slyKeys.length
      ? `Detected values stay in this tab: <code>${slyKeys.join(', ')}</code>. `
      : `No emails, phone numbers or account numbers were detected. `) +
    `Names, addresses and other details are not detected, so remove them yourself before you use an AI model.`;

  const listEl = document.getElementById('findingsList');
  if (res.scan.findings.length === 0) {
    listEl.innerHTML = `<div class="finding Low"><strong>No match for the eight built-in risk patterns.</strong><div style="font-size:12px; color:var(--muted); margin-top:4px;">This does not mean the contract is safe. Read it in full, including price, deliverables and dates.</div></div>`;
  } else {
    listEl.innerHTML = res.scan.findings.map(f => `
      <div class="finding ${f.severity}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <strong style="font-size:13.5px;">${f.title}</strong>
          <span class="sev-badge sev-${f.severity}">${f.severity} Risk</span>
        </div>
        <div class="quote">"${escapeHtml(f.matched_quote)}"</div>
        <div style="font-size:12.3px; color:#cbd5e1; margin-bottom:4px;"><strong>Why it matters:</strong> ${f.explanation}</div>
        <div style="font-size:12.3px; color:var(--emerald);"><strong>Suggested wording:</strong> ${f.suggested_redline}</div>
      </div>
    `).join('');
  }

  document.getElementById('emailOutput').textContent = res.negotiationEmail;

  document.getElementById('traceList').innerHTML = res.trace.map(t => `
    <div class="trace-item">
      <span style="color:var(--muted);">#${t.step}</span>
      <span class="trace-agent">${escapeHtml(t.agent)}</span>
      <span><strong style="color:#e2e8f0;">${escapeHtml(t.action)}</strong>: ${escapeHtml(t.detail)}</span>
    </div>
  `).join('');
}

async function init() {
  document.getElementById('contractInput').value = SAMPLES.freelance;
  loadByokProfile();

  const [manifest, network, links] = await Promise.all([
    fetch('./agent-manifest.json').then(r => r.json()),
    fetch('./clauseguard.network.json').then(r => r.json()),
    fetch('./links.json').then(r => r.json())
  ]);

  const check = validateManifestAndNetwork(manifest, network);
  const badge = document.getElementById('specBadge');
  badge.textContent = check.valid ? 'Network file loaded' : 'Network file invalid';

  const frontName = manifest.networks[0].front_man;
  document.getElementById('agentCountBadge').textContent = `${network.tools.length} Agents`;
  document.getElementById('agentGraphChips').innerHTML = network.tools.map(a => `
    <span class="agent-chip ${a.name === frontName ? 'front' : ''}">
      ${a.name === frontName ? '★' : '↳'} <strong>${a.name}</strong>
    </span>
  `).join('');

  siteActions = createSiteActions({
    slyDataStore,
    onWriteConfirm: ({ action, destination, summary }) => askModal({
      title: 'Save this report?',
      description: 'Check the file name and contents before you approve. Nothing is saved until you do.',
      detailsHtml: `<strong>Action:</strong> <code>${escapeHtml(action)}</code><br/><strong>Destination:</strong> ${escapeHtml(destination)}<br/><strong>Details:</strong> ${escapeHtml(summary)}`,
      approveLabel: 'Save report'
    }),
    onExported: ({ filename, markdown_content }) => {
      // Every saved file carries the notice, including one an AI agent wrote.
      const text = markdown_content.includes(DISCLAIMER) ? markdown_content : `> ${DISCLAIMER}\n\n${markdown_content}`;
      const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }
  });

  runtime = new OpenAgenticRuntime({
    manifest,
    network,
    links,
    siteActions,
    slyDataStore,
    requestPeerConsent: ({ origin, manifestUrl, networkName, purpose }) => askModal({
      title: 'Contact another website?',
      description: 'Your browser will download public agent files from this site.',
      detailsHtml: `<strong>Destination Origin:</strong> <code>${escapeHtml(origin)}</code><br/><strong>Network:</strong> <code>${escapeHtml(networkName)}</code><br/><strong>File:</strong> ${escapeHtml(manifestUrl)}<br/><strong>Purpose:</strong> ${escapeHtml(purpose)}`,
      approveLabel: `Allow ${origin}`
    })
  });

  // Event listeners
  const loadSample = (text) => {
    document.getElementById('contractInput').value = text;
    clearResults('Sample loaded. Select "Run audit" to check it.');
  };
  document.getElementById('btnSampleFreelance').onclick = () => loadSample(SAMPLES.freelance);
  document.getElementById('btnSampleSaas').onclick = () => loadSample(SAMPLES.saas);
  document.getElementById('btnSampleKr').onclick = () => loadSample(SAMPLES.korean);
  document.getElementById('contractInput').oninput = () => {
    if (lastAuditResult) clearResults('The contract changed. Select "Run audit" to check it again.');
  };

  document.getElementById('byokToggle').onchange = updateByokBadge;
  document.getElementById('btnSaveByok').onclick = () => {
    // Saving a key means the visitor wants to use it.
    if (document.getElementById('byokKey').value.trim()) document.getElementById('byokToggle').checked = true;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(getByokConfig()));
    updateByokBadge();
  };
  document.getElementById('btnClearByok').onclick = () => {
    localStorage.removeItem(STORAGE_KEY);
    document.getElementById('byokKey').value = '';
    document.getElementById('byokToggle').checked = false;
    updateByokBadge();
  };

  document.getElementById('btnRunAudit').onclick = async () => {
    const doc = document.getElementById('contractInput').value.trim();
    if (!doc) return;
    const runButton = document.getElementById('btnRunAudit');
    const output = document.getElementById('emailOutput');
    runButton.disabled = true;
    clearResults('Running the audit...');
    try {
      const res = await runtime.runAudit({
        request: 'Audit this contract for traps, isolate PII locally, and draft a balanced counter-proposal.',
        documentText: doc,
        tone: document.getElementById('toneSelect').value,
        byokConfig: getByokConfig(),
        onText: (text) => { output.textContent = text; }
      });
      renderAuditResult(res);
    } catch (err) {
      output.textContent = `The audit stopped: ${err.message}`;
    } finally {
      runButton.disabled = false;
    }
  };

  document.getElementById('btnExportRedline').onclick = async () => {
    if (!lastAuditResult) return;
    const md = [
      `# ClauseGuard contract review`,
      ``,
      `> ${DISCLAIMER}`,
      ``,
      `- Method: ${lastAuditResult.inferenceModeUsed}`,
      `- Rule-based risk score: ${lastAuditResult.scan.risk_score}/100 (${lastAuditResult.scan.risk_level})`,
      `- Contact and account details replaced: ${lastAuditResult.redaction.redacted_count}`,
      `- Document fingerprint: ${lastAuditResult.redaction.redacted_document_hash}`,
      ``,
      `## Flagged Clauses`,
      ...lastAuditResult.scan.findings.map(f => `### ${f.title} (${f.severity})\n> ${f.matched_quote}\n- **Risk:** ${f.explanation}\n- **Suggested wording:** ${f.suggested_redline}\n`),
      `## Draft reply`,
      lastAuditResult.negotiationEmail
    ].join('\n');

    await siteActions.website_export_redline.handler({
      filename: 'clauseguard-redline-report.md',
      markdown_content: md
    });
  };

  document.querySelectorAll('button[data-peer]').forEach(btn => {
    btn.onclick = () => { document.getElementById('peerUrlInput').value = btn.dataset.peer; };
  });

  document.getElementById('btnLoadPeer').onclick = async () => {
    const url = document.getElementById('peerUrlInput').value.trim();
    const statusBox = document.getElementById('peerStatusBox');
    statusBox.innerHTML = `Waiting for your approval...`;
    const out = await runtime.loadPeerNetwork(url).catch((err) => ({ ok: false, blockedBy: 'invalid_url', message: err.message }));
    if (out.ok) {
      statusBox.innerHTML = `<span style="color:var(--emerald);">✔ Loaded:</span> <strong>${escapeHtml(out.peer.brand)}</strong> (<code>${escapeHtml(out.peer.networkName)}</code>, agents: ${escapeHtml(out.peer.agentNames.join(', '))}). Its definition was checked, not run. Your key and contract were not sent.`;
    } else {
      statusBox.innerHTML = `<span style="color:var(--amber);">✖ Not loaded (${escapeHtml(out.blockedBy)}):</span> ${escapeHtml(out.message)}`;
    }
  };

  // Auto-run initial sample audit so the page opens alive with real results
  const initRes = await runtime.runAudit({
    request: 'Audit sample freelance agreement.',
    documentText: SAMPLES.freelance,
    tone: 'collaborative',
    byokConfig: { enabled: false }
  });
  renderAuditResult(initRes);
}

init().catch(err => {
  document.getElementById('specBadge').textContent = 'Init Error: ' + err.message;
});
