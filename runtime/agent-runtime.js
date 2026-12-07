/**
 * ClauseGuard Browser Runtime — Conforms to Worldwide Agentic Web MVP Profile 0.3
 * Implements:
 * 1. Fail-closed manifest + Neuro SAN declarative network validation (§2, §3.1)
 * 2. Bounded multi-agent loop with registered local site actions (§3.1)
 * 3. Direct peer-network URL resolution with explicit visitor origin consent (§3.2)
 * 4. Pluggable inference: Zero-key local fallback OR visitor BYOK OpenAI-compatible router (§4)
 * 5. Deny-by-default sly_data private-context isolation (§5)
 */

export function validateManifestAndNetwork(manifest, network) {
  const errors = [];
  if (!manifest || !Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    errors.push('Manifest must declare at least one network in networks[].');
  }
  const netEntry = manifest?.networks?.[0];
  if (!netEntry?.name || !netEntry?.front_man || !netEntry?.hocon) {
    errors.push('Manifest network entry must include name, front_man, and hocon.');
  }
  if (!network || !Array.isArray(network.tools) || network.tools.length === 0) {
    errors.push('Network definition must declare at least one internal agent in tools[].');
  }

  const names = new Set();
  for (const agent of (network?.tools || [])) {
    if (!agent.name) errors.push('Every agent in tools[] must have a unique name.');
    if (names.has(agent.name)) errors.push(`Duplicate agent name detected: ${agent.name}`);
    names.add(agent.name);
    if (!agent.function?.description) errors.push(`Agent '${agent.name}' is missing function.description.`);
  }
  if (netEntry?.front_man && !names.has(netEntry.front_man)) {
    errors.push(`Declared front_man '${netEntry.front_man}' not found in network tools[].`);
  }
  if (typeof network?.max_steps !== 'number' || network.max_steps < 1 || network.max_steps > 30) {
    errors.push('Network must declare bounded max_steps between 1 and 30.');
  }
  return { valid: errors.length === 0, errors };
}

export function derivePeerManifestUrl(peerNetworkUrl) {
  const u = new URL(peerNetworkUrl);
  if (u.protocol !== 'https:' && u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
    throw new Error('MVP Profile §3.2 requires HTTPS for non-local peer agent sites.');
  }
  const segments = u.pathname.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new Error('Peer network URL must end with the published network name path component.');
  }
  const requestedNetworkName = segments.pop();
  const basePath = segments.length > 0 ? '/' + segments.join('/') + '/' : '/';
  return {
    origin: u.origin,
    siteBase: u.origin + basePath,
    manifestUrl: u.origin + basePath + 'agent-manifest.json',
    requestedNetworkName
  };
}

export class OpenAgenticRuntime {
  constructor({ manifest, network, links, siteActions, slyDataStore, requestPeerConsent }) {
    const check = validateManifestAndNetwork(manifest, network);
    if (!check.valid) {
      throw new Error('Fail-closed validation error: ' + check.errors.join(' | '));
    }
    this.manifest = manifest;
    this.network = network;
    this.links = links || { version: 1, networks: {} };
    this.siteActions = siteActions;
    this.slyDataStore = slyDataStore;
    this.requestPeerConsent = requestPeerConsent;
    this.consentedOrigins = new Set();
    this.loadedPeers = new Map();
    this.maxSteps = network.max_steps || 10;
  }

  /**
   * Tenet 2 §3.2: Resolve & load a peer agent site into the caller's browser after explicit consent.
   * Strictly sends NO BYOK credentials and NO private sly_data.
   */
  async loadPeerNetwork(peerNetworkUrl) {
    const info = derivePeerManifestUrl(peerNetworkUrl);

    if (!this.consentedOrigins.has(info.origin)) {
      const approved = await this.requestPeerConsent({
        origin: info.origin,
        manifestUrl: info.manifestUrl,
        networkName: info.requestedNetworkName,
        purpose: `Fetch public agent-manifest.json and declarative network definition for '${info.requestedNetworkName}'. Your BYOK API key and private sly_data will NOT be sent to this origin.`
      });
      if (!approved) {
        return { ok: false, blockedBy: 'visitor_consent', origin: info.origin, message: `Visitor declined contact with ${info.origin}.` };
      }
      this.consentedOrigins.add(info.origin);
    }

    try {
      const mRes = await fetch(info.manifestUrl, { method: 'GET', mode: 'cors', credentials: 'omit' });
      if (!mRes.ok) {
        return { ok: false, blockedBy: 'http_error', origin: info.origin, message: `Peer manifest returned HTTP ${mRes.status} at ${info.manifestUrl}.` };
      }
      const peerManifest = await mRes.json();
      const match = (peerManifest.networks || []).find(n => n.name === info.requestedNetworkName);
      if (!match) {
        return {
          ok: false,
          blockedBy: 'exact_match_failed',
          origin: info.origin,
          message: `Peer manifest does not export exact network '${info.requestedNetworkName}' (fail-closed per §3.2).`
        };
      }

      const defUrl = new URL(match.hocon, info.siteBase).toString();
      const defOrigin = new URL(defUrl).origin;
      if (defOrigin !== info.origin && !this.consentedOrigins.has(defOrigin)) {
        const redirOk = await this.requestPeerConsent({
          origin: defOrigin,
          manifestUrl: defUrl,
          networkName: match.name,
          purpose: 'Peer manifest references network definition on a different origin (redirect/origin-change check per §5).'
        });
        if (!redirOk) {
          return { ok: false, blockedBy: 'redirect_consent', origin: defOrigin, message: `Visitor declined redirected origin ${defOrigin}.` };
        }
        this.consentedOrigins.add(defOrigin);
      }

      const dRes = await fetch(defUrl, { method: 'GET', mode: 'cors', credentials: 'omit' });
      if (!dRes.ok) {
        return { ok: false, blockedBy: 'def_fetch_error', origin: defOrigin, message: `Peer network JSON returned HTTP ${dRes.status}.` };
      }
      const peerNetwork = await dRes.json();
      const peerValidation = validateManifestAndNetwork(
        { networks: [match] },
        { ...peerNetwork, max_steps: peerNetwork.max_steps || 10 }
      );
      if (!peerValidation.valid) {
        return { ok: false, blockedBy: 'invalid_peer_network', origin: info.origin, message: peerValidation.errors.join('; ') };
      }

      const loaded = {
        url: peerNetworkUrl,
        origin: info.origin,
        brand: peerManifest.brand || info.origin,
        networkName: match.name,
        frontMan: match.front_man,
        description: match.description || peerNetwork.metadata?.description || '',
        agentCount: (peerNetwork.tools || []).length,
        agentNames: (peerNetwork.tools || []).map(t => t.name)
      };
      this.loadedPeers.set(peerNetworkUrl, loaded);
      return { ok: true, peer: loaded };
    } catch (err) {
      return {
        ok: false,
        blockedBy: 'cors_or_network',
        origin: info.origin,
        message: `Browser CORS/network policy blocked fetch to ${info.manifestUrl} (${err.message}). Fail-closed per §2.1.`
      };
    }
  }

  /**
   * Execute the ClauseGuard multi-agent graph (bounded by maxSteps).
   * Supports Local Zero-Key Engine OR Visitor BYOK OpenAI-compatible inference.
   */
  async runAudit({ request, documentText, tone = 'collaborative', byokConfig }) {
    const trace = [];
    let steps = 0;
    const stepGuard = (agent, action, detail) => {
      steps += 1;
      if (steps > this.maxSteps) {
        throw new Error(`Execution budget exceeded (max_steps=${this.maxSteps}).`);
      }
      trace.push({ step: steps, timestamp: new Date().toISOString().slice(11, 19), agent, action, detail });
    };

    stepGuard('clause_concierge', 'dispatch', `Received request (${documentText.length} chars). Routing to privacy_redactor first to enforce sly_data boundary.`);

    // Agent 1: privacy_redactor -> local site action website_redact_document
    const redactRes = await this.siteActions.website_redact_document.handler({ document_text: documentText });
    stepGuard(
      'privacy_redactor',
      'site_action:website_redact_document',
      `Redacted ${redactRes.redacted_count} PII item(s) locally into sly_data (hash=${redactRes.redacted_document_hash}).`
    );

    // Agent 2: risk_clause_scanner -> local site action website_scan_clauses
    const scanRes = await this.siteActions.website_scan_clauses.handler({ redacted_text: redactRes.redacted_text });
    stepGuard(
      'risk_clause_scanner',
      'site_action:website_scan_clauses',
      `Scanned redacted text: ${scanRes.finding_count} risky clause(s) flagged — Score ${scanRes.risk_score}/100 (${scanRes.risk_level}).`
    );

    // Agent 3: negotiation_drafter -> Local Deterministic OR Visitor BYOK LLM Router
    let negotiationEmail = '';
    let inferenceModeUsed = 'local-deterministic-v1';

    if (byokConfig && byokConfig.enabled) {
      if (!byokConfig.apiKey || !byokConfig.baseUrl || !byokConfig.model) {
        throw new Error('BYOK mode enabled without router URL, model, or API key. Stopping inference per MVP Spec §4.');
      }
      stepGuard(
        'negotiation_drafter',
        'byok_inference_call',
        `Calling visitor-selected router ${new URL(byokConfig.baseUrl).origin} (model: ${byokConfig.model}) with PII-redacted findings only. Raw sly_data stripped.`
      );
      negotiationEmail = await this._callByokRouter(byokConfig, {
        request,
        tone,
        redactedText: redactRes.redacted_text,
        findings: scanRes.findings
      });
      inferenceModeUsed = `byok:${byokConfig.model}`;
    } else {
      negotiationEmail = this._buildDeterministicRedline(scanRes.findings, tone);
      stepGuard(
        'negotiation_drafter',
        'local_synthesis',
        `Generated ${tone} counter-proposal email & redline checklist using zero-key browser engine.`
      );
    }

    const peerSummary = Array.from(this.loadedPeers.values());
    stepGuard(
      'clause_concierge',
      'complete',
      `Returned grounded report (${scanRes.finding_count} findings, ${peerSummary.length} peer network(s) composed) within ${steps}/${this.maxSteps} step budget.`
    );

    return {
      inferenceModeUsed,
      redaction: redactRes,
      scan: scanRes,
      negotiationEmail,
      loadedPeers: peerSummary,
      trace
    };
  }

  async _callByokRouter(byokConfig, { request, tone, redactedText, findings }) {
    const endpoint = byokConfig.baseUrl.replace(/\/+$/, '') + '/chat/completions';
    const systemPrompt =
      'You are the negotiation_drafter agent in the ClauseGuard Open Agentic Web network. ' +
      'Write a concise, practical counter-proposal email and bulleted clause redlines strictly grounded in the provided findings. ' +
      'Never invent clauses or provide formal legal representation. Tone: ' + tone;

    const userPrompt =
      `Visitor request: ${request}\n\n` +
      `Detected risky clauses:\n${JSON.stringify(findings, null, 2)}\n\n` +
      `Redacted contract excerpt:\n${redactedText.slice(0, 2500)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${byokConfig.apiKey}`
      },
      body: JSON.stringify({
        model: byokConfig.model,
        temperature: 0.25,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`BYOK router returned HTTP ${res.status}: ${errText.slice(0, 180)}`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || this._buildDeterministicRedline(findings, tone);
  }

  _buildDeterministicRedline(findings, tone) {
    if (!findings || findings.length === 0) {
      return `Subject: Quick review of the agreement\n\nHi there,\n\nThank you for sending over the draft agreement. My initial ClauseGuard check did not detect standard high-risk traps (unlimited liability, broad IP grab, silent auto-renewal, or Net-60 delays). I am ready to move forward once final dates and deliverables are confirmed.\n\nBest regards,\n[Your Name]`;
    }
    const opener =
      tone === 'firm'
        ? 'Before signing, we need to align on a few standard risk-allocation items:'
        : tone === 'concise'
        ? 'Could we make the following quick updates before signature?'
        : 'Thank you for sharing the agreement! Everything looks promising overall—before signing, could we make a few standard adjustments so terms are balanced for both sides?';

    const bullets = findings
      .map((f, idx) => `${idx + 1}. **${f.title} (${f.severity})**\n   - Proposed revision: ${f.suggested_redline}`)
      .join('\n');

    return `Subject: Minor redline suggestions on the draft agreement\n\nHi [Counterparty Name],\n\n${opener}\n\n${bullets}\n\nHappy to jump on a 5-minute call if helpful—once updated, I can sign right away.\n\nBest regards,\n[Your Name]`;
  }
}
