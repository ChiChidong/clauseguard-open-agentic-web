# Devpost Submission Kit — Open Agentic Web Challenge ($10,000 USD)

- **Hackathon URL:** https://cognizant-agenticweb.devpost.com/
- **Deadline:** January 11, 2027, 16:00 UTC (한국시간 2027-01-12 오전 01:00)
- **Prizes:** 1st \$5,000 / 2nd \$3,000 / 3rd \$2,000 + Mozilla Otari credits
- **Mandatory Submission Checklist:**
  1. Deploy `open-agentic-web-mvp/` to a public HTTPS URL (Cloudflare Pages or GitHub Pages — zero backend needed!).
  2. Push `open-agentic-web-mvp/` to a public GitHub repository.
  3. Record a **90-second (<2 min) demo video** with **your own real voice** (no AI voice/avatar — strictly required by rules!).
  4. Optional bonus visibility: Open a 1-line PR adding your live URL to `cognizant-ai-labs/agentic-web/docs/agentic_websites.md`.

---

## Copy-Paste Devpost Fields

### Project Name
`ClauseGuard — Privacy-First Open Agentic Contract Auditor`

### Tagline (max 100 chars)
`In-browser 4-agent contract risk auditor with local sly_data PII isolation, BYOK & peer linking.`

### Inspiration
Freelancers, founders, and everyday users routinely paste sensitive contracts containing emails, phone numbers, and bank accounts into closed SaaS AI chatbots—surrendering their private data while locking themselves into one vendor's model. The Open Agentic Web unlocks a better pattern: a portable, inspectable multi-agent network that runs right inside the user's browser, isolates personal data locally, lets the user pick their own inference router (or zero-key local mode), and composes safely with peer agentic websites.

### What it does
**ClauseGuard** publishes a spec-conformant **Worldwide Agentic Web MVP Profile 0.3** bundle (`agent-manifest.json`, `clauseguard.network.json`, `links.json`, `.well-known/agent-card.json`) powered by a lightweight zero-server ES module browser runtime:
1. **Local `sly_data` PII Isolation (`privacy_redactor`):** Strips emails, phone numbers, bank accounts, and IDs inside the browser before any model or peer sees the text.
2. **Grounded Clause Risk Audit (`risk_clause_scanner`):** Flags unlimited liability, overbroad IP assignment, silent auto-renewal, Net-60/pay-when-paid delays, unilateral termination, and broad non-competes with verbatim quotes.
3. **Negotiation Counter-Proposal Drafting (`negotiation_drafter`):** Generates balanced redline wording and a ready-to-send email using either our **Zero-Key Local Engine** or the visitor's **BYOK OpenAI-compatible router** (Mozilla Otari, OpenAI, OpenRouter, Ollama).
4. **Explicit Consent & Write Gates:** Downloading/exporting a redline report triggers a §3.1 write-action approval modal; connecting to live peer agentic sites (`Plainly`, `Agent Customs`, `NandaSeal`) triggers a §3.2 origin consent modal and never sends BYOK keys or `sly_data`.

### How we built it
Pure standards-based HTML, CSS, ES Modules, and JSON with zero server-side code. Includes a 7-assertion automated Node.js conformance suite (`tests/conformance.test.mjs`) verifying Tenets 1–3, HTTPS peer manifest derivation, fail-closed consent, `sly_data` isolation, write confirmation, and BYOK key enforcement.

---

## 90-Second Demo Video Script (Read in your own voice!)

- **0:00–0:15 (Hook):** "Hi, I'm [Name], and this is ClauseGuard—an Open Agentic Website that audits risky contracts right inside your browser with zero backend servers."
- **0:15–0:35 (Tenet 1 & Local Privacy):** "At the top you can inspect our public `agent-manifest.json`, 4-agent `clauseguard.network.json`, and `links.json`. When I click Run Multi-Agent Audit on this freelance contract, `privacy_redactor` strips the email, phone, and bank account locally into browser `sly_data` first—so personal data never leaves the page."
- **0:35–0:55 (Findings + Write Action Gate):** "Next, `risk_clause_scanner` cites four high-risk clauses verbatim, and `negotiation_drafter` produces a polite counter-proposal email. Clicking Export Redline triggers an explicit MVP Profile 0.3 write-action confirmation modal before saving."
- **0:55–1:15 (Tenet 2 & 3 — Peer Consent + BYOK):** "On the right, visitors can switch from Zero-Key Local Mode to their own Mozilla Otari or OpenAI BYOK key stored only in browser localStorage, or connect to live peer agentic websites like Plainly or Agent Customs through our explicit origin consent dialog—never sharing keys with peer origins."
- **1:15–1:25 (Close):** "All 7 conformance tests pass, and anyone can inspect or link to ClauseGuard directly over HTTPS and CORS. Thanks for watching!"
