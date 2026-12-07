# ClauseGuard — Open Agentic Web Contract & Fine-Print Auditor

**Live Demo:** https://clauseguard-mvp.pages.dev/  
**Agent Manifest:** https://clauseguard-mvp.pages.dev/agent-manifest.json  
**Agent Network JSON:** https://clauseguard-mvp.pages.dev/clauseguard.network.json

Built for the **Open Agentic Web Challenge** (Cognizant AI Lab, MIT Media Lab NANDA, Mozilla Otari, AWS).

**ClauseGuard** is a zero-server, static Open Agentic Website that runs a **4-agent declarative multi-agent network** directly in the visitor's browser to redact sensitive PII locally (`sly_data` isolation), flag high-risk commercial clauses in freelance/SaaS/lease agreements, draft balanced redline counter-proposals, and compose with other published Open Agentic Websites via consent-first peer loading.

## Conformance to Worldwide Agentic Web MVP Profile 0.3

| Tenet / Spec Requirement | ClauseGuard Implementation |
|---|---|
| **Portable Multi-Agent Graph (§2)** | Declarative 4-agent network (`clause_concierge`, `privacy_redactor`, `risk_clause_scanner`, `negotiation_drafter`) in `clauseguard.network.json` + `agent-manifest.json` + `links.json` + `.well-known/agent-card.json` |
| **Browser Runtime & Fail-Closed Validation (§3.1)** | Zero-dependency ES Module runtime (`runtime/agent-runtime.js`) validates manifest/network before any invocation and enforces `max_steps: 10` |
| **Local Site Actions + Write Confirmation (§3.1)** | Typed JSON-Schema site actions (`website_redact_document`, `website_scan_clauses`, `website_export_redline`) with explicit modal confirmation before write/export |
| **Consent-First Peer Site Loading (§3.2)** | Resolves peer network URLs to `<siteBase>/agent-manifest.json`, prompts explicit destination origin consent, verifies exact network name match, and never forwards BYOK keys or `sly_data` |
| **Pluggable Inference & BYOK (§4)** | Works instantly with Zero-Key Local Engine OR visitor BYOK OpenAI-compatible router (Mozilla Otari, OpenAI, OpenRouter, local Ollama) with origin-scoped `localStorage` and 1-click key deletion |
| **Private Context Isolation (§5)** | Emails, phone numbers, bank accounts, and IDs are redacted locally into browser `sly_data` (deny-by-default across origins) |
| **CORS Cross-Origin Hosting (§3.4)** | `_headers` enables `Access-Control-Allow-Origin: *` on all public agent artifacts for Cloudflare Pages / static hosts |

## Run Conformance Tests Locally

```bash
node tests/conformance.test.mjs
```

## Deploy in 30 Seconds (Zero Backend)
- **Cloudflare Pages:** Drag-and-drop this folder (or connect GitHub repo) — `_headers` automatically sets CORS headers for cross-origin peer calls.
- **GitHub Pages:** Push this folder to a public repo and enable GitHub Pages on `main` root.
