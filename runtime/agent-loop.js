/**
 * ClauseGuard agent loop: runs the published network definition on a model.
 *
 * Every agent's system prompt is the `instructions` text from clauseguard.network.json, and
 * its callable tools come from its `tools` list: other agents, or registered site actions.
 * The loop is bounded by model calls, agent depth and elapsed time.
 */

export const LOOP_LIMITS = { maxModelCalls: 24, maxDepth: 4, maxElapsedMs: 120000 };

/** Read an OpenAI-compatible chat completion, streamed (SSE) or plain JSON. */
export async function readChatCompletion(res, onText = () => {}) {
  const type = res.headers?.get?.('content-type') || '';
  if (!type.includes('text/event-stream')) {
    const data = await res.json();
    if (data?.error) throw new Error(`Model router error: ${data.error.message || 'unknown error'}`);
    const message = data?.choices?.[0]?.message || {};
    if (message.content) onText(message.content);
    return { content: message.content || '', toolCalls: message.tool_calls || [] };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const toolCalls = [];
  let content = '';
  let buffer = '';

  const readLine = (line) => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    const chunk = JSON.parse(payload);
    if (chunk.error) throw new Error(`Model router error: ${chunk.error.message || 'unknown error'}`);
    const delta = chunk.choices?.[0]?.delta || {};
    if (delta.content) {
      content += delta.content;
      onText(content);
    }
    for (const part of delta.tool_calls || []) {
      const i = part.index ?? 0;
      toolCalls[i] ||= { id: '', type: 'function', function: { name: '', arguments: '' } };
      if (part.id) toolCalls[i].id = part.id;
      if (part.function?.name) toolCalls[i].function.name += part.function.name;
      if (part.function?.arguments) toolCalls[i].function.arguments += part.function.arguments;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = done ? '' : lines.pop();
    lines.forEach(readLine);
    if (done) break;
  }
  return { content, toolCalls: toolCalls.filter(Boolean) };
}

/** Check tool arguments against the small JSON Schema subset this site uses. */
export function checkArguments(schema, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return 'Arguments must be a JSON object.';
  for (const key of schema?.required || []) {
    if (args[key] === undefined) return `Missing required argument "${key}".`;
  }
  for (const [key, value] of Object.entries(args)) {
    const rule = schema?.properties?.[key];
    if (!rule) continue; // JSON Schema allows extra fields; runTool drops them for site actions.
    if (rule.type === 'string' && typeof value !== 'string') return `Argument "${key}" must be a string.`;
    if (rule.minLength && value.length < rule.minLength) return `Argument "${key}" is too short.`;
    if (rule.enum && !rule.enum.includes(value)) return `Argument "${key}" must be one of: ${rule.enum.join(', ')}.`;
  }
  return null;
}

export class AgentLoop {
  constructor({ network, siteActions, router, trace, fetchImpl, limits = {} }) {
    this.agents = new Map(network.tools.map((agent) => [agent.name, agent]));
    this.siteActions = siteActions;
    this.router = router;
    this.trace = trace;
    this.fetch = fetchImpl || ((...args) => fetch(...args));
    this.limits = { ...LOOP_LIMITS, ...limits };
    this.stepsPerAgent = network.max_steps || 10;
    this.modelCalls = 0;
    this.deadline = Date.now() + this.limits.maxElapsedMs;
  }

  /** Turn an agent's `tools` list into function schemas the model can call. */
  toolsFor(agent) {
    const offered = [];
    for (const name of agent.tools || []) {
      const child = this.agents.get(name);
      const action = this.siteActions[name];
      if (child) {
        offered.push({
          type: 'function',
          function: {
            name,
            description: child.function.description,
            parameters: child.function.parameters || { type: 'object', properties: {} }
          }
        });
      } else if (action) {
        const note = action.effect === 'read' ? '' : ' The visitor must approve this action before it runs.';
        offered.push({
          type: 'function',
          function: { name, description: action.purpose + note, parameters: action.schema }
        });
      } else {
        this.trace(agent.name, 'tool_unavailable', `"${name}" is a peer network. Peers are not run in this version, so it was not offered to the model.`);
      }
    }
    return offered;
  }

  async callModel(agentName, messages, tools, onText) {
    if (this.modelCalls >= this.limits.maxModelCalls) {
      throw new Error(`Stopped: this run reached its limit of ${this.limits.maxModelCalls} model calls.`);
    }
    const remaining = this.deadline - Date.now();
    if (remaining <= 0) throw new Error('Stopped: this run reached its time limit.');
    this.modelCalls += 1;

    const body = { model: this.router.model, temperature: 0.2, stream: true, messages };
    if (tools.length > 0) body.tools = tools;

    const signal = AbortSignal.timeout(remaining);
    const res = await this.fetch(this.router.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.router.apiKey}` },
      body: JSON.stringify(body),
      signal
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`The model router returned HTTP ${res.status}. ${detail.slice(0, 180)}`);
    }
    this.trace(agentName, 'model_call', `Model call ${this.modelCalls} to ${new URL(this.router.baseUrl).origin} (${this.router.model}).`);
    return readChatCompletion(res, onText);
  }

  async runTool(agent, call, depth) {
    const name = call.function.name;
    if (!(agent.tools || []).includes(name)) return { ok: false, error: `Tool "${name}" is not available to this agent.` };

    let args;
    try {
      args = JSON.parse(call.function.arguments || '{}');
    } catch {
      return { ok: false, error: 'Arguments were not valid JSON.' };
    }

    const child = this.agents.get(name);
    const action = this.siteActions[name];
    const problem = checkArguments(child ? child.function.parameters : action?.schema, args);
    if (problem) return { ok: false, error: problem };

    if (child) {
      if (depth + 1 >= this.limits.maxDepth) return { ok: false, error: 'Agent depth limit reached.' };
      this.trace(agent.name, 'delegate', `Handed work to ${name}.`);
      return { ok: true, answer: await this.runAgent(name, JSON.stringify(args), depth + 1) };
    }

    const started = Date.now();
    const known = Object.fromEntries(Object.entries(args).filter(([key]) => action.schema.properties[key]));
    const result = await action.handler(known);
    // Time the visitor spends reading an approval dialog does not count against the run.
    if (action.effect !== 'read') this.deadline += Date.now() - started;
    this.trace(agent.name, `site_action:${name}`, result.ok ? 'Completed in the browser.' : result.reason || 'Did not run.');
    return result;
  }

  /** Run one agent until it answers in text. */
  async runAgent(name, userText, depth = 0, onText = () => {}) {
    const agent = this.agents.get(name);
    const tools = this.toolsFor(agent);
    const messages = [
      { role: 'system', content: agent.instructions },
      { role: 'user', content: userText }
    ];
    for (let step = 1; step <= this.stepsPerAgent; step += 1) {
      const reply = await this.callModel(name, messages, tools, onText);
      if (reply.toolCalls.length === 0) {
        if (!reply.content.trim()) throw new Error(`${name} returned an empty answer.`);
        return reply.content.trim();
      }
      messages.push({ role: 'assistant', content: reply.content || null, tool_calls: reply.toolCalls });
      for (const call of reply.toolCalls) {
        const result = await this.runTool(agent, call, depth);
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    throw new Error(`${name} reached its limit of ${this.stepsPerAgent} steps without an answer.`);
  }
}
