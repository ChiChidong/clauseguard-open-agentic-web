/**
 * ClauseGuard Local Site Actions (Open Agentic Web MVP Profile 0.3 §3.1)
 * Each action declares name, purpose, JSON Schema input, effect classification, and handler.
 */

export const RISK_RULES = [
  {
    id: 'UNLIMITED_LIABILITY',
    title: 'Unlimited Liability / Uncapped Indemnification',
    severity: 'High',
    pattern: /(unlimited\s+liability|indemnify\s+and\s+hold\s+harmless[^.]{0,120}(all|any)\s+(claims|damages|losses)|without\s+cap|책임\s*한도\s*없|무제한\s*배상|일체의\s*손해를\s*배상)/i,
    explanation: 'May expose you to losses far above the value of the contract.',
    suggestedRedline: 'Cap aggregate liability of either party to 100% of fees actually paid under this Agreement in the preceding 12 months, excluding willful misconduct.'
  },
  {
    id: 'BROAD_IP_ASSIGNMENT',
    title: 'IP Assignment That May Include Your Existing Tools',
    severity: 'High',
    pattern: /(all\s+intellectual\s+property[^.]{0,120}(pre-existing|prior|background|worldwide|perpetual)|work\s+made\s+for\s+hire[^.]{0,100}all\s+inventions|모든\s*지식재산권[^.]{0,60}(귀속|양도)|사전\s*보유\s*기술)/i,
    explanation: 'May transfer ownership of your reusable libraries, templates, or pre-existing tools alongside project deliverables.',
    suggestedRedline: 'Limit IP assignment strictly to custom Project Deliverables upon full payment; retain ownership of all Pre-Existing IP and general utilities with a non-exclusive license to Client.'
  },
  {
    id: 'AUTO_RENEWAL_LOCKIN',
    title: 'Auto-Renewal With an Early Cancellation Deadline',
    severity: 'High',
    pattern: /(automatically\s+renew|auto-?renew[^.]{0,120}(60|90|30)\s*days|자동\s*갱신|해지\s*통보[^.]{0,40}전까지)/i,
    explanation: 'Locks you into another full billing cycle unless cancelled weeks in advance.',
    suggestedRedline: 'Require written opt-in renewal or advance reminder notice 30 days prior, with cancellation allowed up to 7 days before renewal.'
  },
  {
    id: 'DELAYED_PAYMENT',
    title: 'Slow Payment Terms (Net 45 or Longer, or Pay-When-Paid)',
    severity: 'Medium',
    pattern: /(net\s*(45|60|90|120)|within\s+(45|60|90)\s+days|pay-?when-?paid|60일\s*이내\s*지급|검수\s*완료\s*후\s*(45|60)일)/i,
    explanation: 'Delays your cash flow, and may make your payment depend on someone else paying first.',
    suggestedRedline: 'Set payment terms to Net-15 from invoice date, with 1.5% monthly late fee and deemed acceptance if no written defect notice is given within 7 business days.'
  },
  {
    id: 'UNILATERAL_TERMINATION',
    title: 'One-Sided Termination Without Compensation',
    severity: 'Medium',
    pattern: /(terminate\s+at\s+any\s+time\s+without\s+(cause|notice|liability)|일방적으로\s*해지|사전\s*통보\s*없이\s*해지)/i,
    explanation: 'Allows one party to cancel mid-project without paying for completed work.',
    suggestedRedline: 'Require 14 days written notice for termination for convenience plus pro-rata payment for all work completed and non-cancellable commitments.'
  },
  {
    id: 'UNILATERAL_CHANGES',
    title: 'One-Sided Changes to Price or Terms',
    severity: 'Medium',
    pattern: /(unilateral(ly)?\s+(modif|chang|amend)|(modify|change|amend)[^.]{0,80}at\s+any\s+time|일방적으로\s*변경|사전\s*통보\s*없이\s*변경)/i,
    explanation: 'Lets one party change the price or terms after you have agreed to them.',
    suggestedRedline: 'Require 30 days written notice of any change to price or service limits, and let the customer cancel without penalty before the change takes effect.'
  },
  {
    id: 'BROAD_NON_COMPETE',
    title: 'Broad Non-Compete / Exclusivity Restriction',
    severity: 'High',
    pattern: /(non-?compete|not\s+(work|provide\s+services)\s+for\s+any\s+(competitor|similar\s+business)|경업\s*금지|동종\s*업계\s*금지)/i,
    explanation: 'Restricts your ability to serve other clients in your own industry after this engagement ends.',
    suggestedRedline: 'Replace non-compete with standard mutual confidentiality and narrow non-solicitation of direct project personnel.'
  },
  {
    id: 'ARBITRATION_FOREIGN_VENUE',
    title: 'Dispute Venue or Class Action Waiver',
    severity: 'Low',
    pattern: /(binding\s+arbitration|class\s+action\s+waiver|exclusive\s+jurisdiction\s+of\s+[^.]{0,40}(delaware|cayman|singapore|london)|관할\s*법원)/i,
    explanation: 'May force costly out-of-jurisdiction dispute resolution or waive small-claims remedies.',
    suggestedRedline: 'Preserve small-claims court eligibility and allow remote mediation before formal arbitration in a mutually convenient venue.'
  }
];

function extractSentence(text, index, matchLength) {
  const start = Math.max(0, text.lastIndexOf('\n', index) + 1);
  const nextNl = text.indexOf('\n', index + matchLength);
  const end = nextNl === -1 ? Math.min(text.length, index + matchLength + 140) : nextNl;
  return text.slice(start, end).trim();
}

export function createSiteActions({ slyDataStore, onWriteConfirm, onExported }) {
  return {
    website_redact_document: {
      name: 'website_redact_document',
      purpose: 'Replace detected emails, phone numbers and account numbers with placeholders in the browser.',
      effect: 'read',
      schema: {
        type: 'object',
        required: ['document_text'],
        properties: { document_text: { type: 'string', minLength: 1 } }
      },
      async handler({ document_text }) {
        const redactedItems = [];
        let clean = document_text;
        // Forget values from an earlier contract.
        for (const key of ['user_email', 'user_phone', 'bank_account', 'tax_id']) delete slyDataStore[key];

        const patterns = [
          { type: 'user_email', tag: '[REDACTED_EMAIL]', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
          { type: 'user_phone', tag: '[REDACTED_PHONE]', re: /(\+?\d{1,3}[-.\s]?)?(\(?\d{2,3}\)?[-.\s]?)\d{3,4}[-.\s]?\d{4}\b/g },
          { type: 'bank_account', tag: '[REDACTED_ACCOUNT]', re: /\b\d{3,4}-\d{2,6}-\d{4,7}\b/g },
          { type: 'tax_id', tag: '[REDACTED_ID]', re: /\b\d{3}-\d{2}-\d{4}\b|\b\d{6}-[1-4]\d{6}\b/g }
        ];

        for (const p of patterns) {
          clean = clean.replace(p.re, (match) => {
            redactedItems.push({ field: p.type, placeholder: p.tag, length: match.length });
            if (!slyDataStore[p.type]) slyDataStore[p.type] = [];
            if (!slyDataStore[p.type].includes(match)) slyDataStore[p.type].push(match);
            return p.tag;
          });
        }

        // Compute deterministic short hash of redacted text (allowed downstream field)
        let hash = 2166136261;
        for (let i = 0; i < clean.length; i++) {
          hash ^= clean.charCodeAt(i);
          hash = Math.imul(hash, 16777619);
        }
        const docHash = 'fnv1a_' + (hash >>> 0).toString(16).padStart(8, '0');
        slyDataStore.redacted_document_hash = docHash;

        return {
          ok: true,
          redacted_text: clean,
          redacted_count: redactedItems.length,
          redacted_summary: redactedItems,
          redacted_document_hash: docHash,
          sly_data_boundary: 'Raw PII retained locally in caller browser sly_data; deny-by-default across origins.'
        };
      }
    },

    website_scan_clauses: {
      name: 'website_scan_clauses',
      purpose: 'Scan PII-redacted contract text for risky commercial clauses with verbatim quotes.',
      effect: 'read',
      schema: {
        type: 'object',
        required: ['redacted_text'],
        properties: { redacted_text: { type: 'string', minLength: 1 } }
      },
      async handler({ redacted_text }) {
        const findings = [];
        for (const rule of RISK_RULES) {
          const m = rule.pattern.exec(redacted_text);
          if (m) {
            findings.push({
              id: rule.id,
              title: rule.title,
              severity: rule.severity,
              matched_quote: extractSentence(redacted_text, m.index, m[0].length),
              explanation: rule.explanation,
              suggested_redline: rule.suggestedRedline
            });
          }
        }
        const weights = { High: 28, Medium: 15, Low: 6 };
        const rawRisk = findings.reduce((acc, f) => acc + (weights[f.severity] || 5), 0);
        const riskScore = Math.min(100, rawRisk);
        const riskLevel = riskScore >= 60 ? 'High Risk' : riskScore >= 25 ? 'Moderate Risk' : 'Low Risk';

        return {
          ok: true,
          risk_score: riskScore,
          risk_level: riskLevel,
          finding_count: findings.length,
          findings
        };
      }
    },

    website_export_redline: {
      name: 'website_export_redline',
      purpose: 'Export the generated redline report and counter-proposal email as a downloadable Markdown file.',
      effect: 'write',
      schema: {
        type: 'object',
        required: ['filename', 'markdown_content'],
        properties: {
          filename: { type: 'string', minLength: 3 },
          markdown_content: { type: 'string', minLength: 10 }
        }
      },
      async handler({ filename, markdown_content }) {
        const approved = await onWriteConfirm({
          action: 'website_export_redline',
          destination: `Local Browser Download (${filename})`,
          summary: `Export ${markdown_content.length} characters. Starts with: "${markdown_content.slice(0, 160)}"`
        });
        if (!approved) {
          return { ok: false, reason: 'Visitor declined write/export confirmation.' };
        }
        if (typeof onExported === 'function') {
          onExported({ filename, markdown_content });
        }
        return { ok: true, exported_file: filename, bytes: markdown_content.length };
      }
    }
  };
}
