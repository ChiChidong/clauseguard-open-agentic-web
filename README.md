# ClauseGuard

ClauseGuard finds risky wording in freelance contracts and subscription terms, quotes the clause, suggests a change and drafts a reply. It runs in your browser and has no backend.

**Not legal advice.** ClauseGuard can miss or misread clauses. Ask a qualified lawyer before you sign or rely on it.

- Live site: https://clauseguard-mvp.pages.dev/
- Agent manifest: https://clauseguard-mvp.pages.dev/agent-manifest.json
- Agent network: https://clauseguard-mvp.pages.dev/clauseguard.network.json

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

## Two ways to run it

| | Local rules (default) | Your own API key |
|---|---|---|
| What runs | Eight text patterns and a reply template. No AI model. | The same local checks, then the four published agents on the model you choose. |
| What leaves the browser | Nothing from your contract. | The contract after detected emails, phone numbers and account numbers are replaced. Names, addresses and anything the patterns miss are sent. |
| Where it goes | Nowhere. | Only to the router URL you enter, such as Otari, OpenAI or OpenRouter. |
| Where the key is kept | No key. | Unencrypted in this browser's `localStorage` after you select **Save key**. **Delete key** removes it. |

The risk score always comes from the local rules.

## The agent network

`clauseguard.network.json` declares four agents. With a key, `runtime/agent-loop.js` sends each agent's published `instructions` to the model and offers it only the tools in its `tools` list.

| Agent | Can call |
|---|---|
| `clause_concierge` (front agent) | The other three agents |
| `privacy_redactor` | `website_redact_document` |
| `risk_clause_scanner` | `website_scan_clauses` |
| `negotiation_drafter` | `website_export_redline`, which asks you before it saves a file |

A run stops after 10 steps per agent, 24 model calls or two minutes.

## Known limits

- The rules match English and Korean patterns. They do not understand negation, so "no non-compete" is still flagged.
- ClauseGuard can load and check another site's agent definition after you agree. It does not run that site's agents.
- `.well-known/agent-card.json` is descriptive. There is no hosted A2A endpoint.

## Tests

Node.js 22 or newer, no packages to install:

```bash
node tests/conformance.test.mjs
node --test tests/agent-loop.test.mjs
```

The organizer's [Stage 1 check](https://github.com/cognizant-ai-labs/agentic-web/tree/main/conformance) is separate:

```bash
node conformance/check_site.mjs https://clauseguard-mvp.pages.dev/
```

## Run or deploy

Serve this folder with any static web server. On Cloudflare Pages, `_headers` lets other sites read the agent files.
