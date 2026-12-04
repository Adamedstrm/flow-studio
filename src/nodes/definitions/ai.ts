import { BookOpenText, Bot, ScanText, Tags } from 'lucide-react';
import type { JsonObject, JsonValue } from '../../types/workflow';
import { bool, num, rows, str, truncate } from '../../lib/config';
import { stringify } from '../../engine/expressions';
import { EXTRACTORS, KNOWLEDGE_BASES, agentRespond, classifyIntent, lookupArticles } from '../sim/ai';
import type { NodeDefinition } from '../types';

const OUT = [{ id: 'out' }];

export const intentClassification: NodeDefinition = {
  type: 'intentClassification',
  category: 'ai',
  label: 'Intent Classification',
  description: 'Labels a message with the most likely intent. Simulated with keyword matching.',
  icon: Tags,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'text', label: 'Text to classify', type: 'expression', placeholder: '{{trigger.message}}', required: true },
    {
      key: 'intents',
      label: 'Intents',
      type: 'keyValue',
      keyLabel: 'Intent',
      addLabel: 'Add intent',
      valueLabel: 'Example keywords',
      keyPlaceholder: 'delivery',
      valuePlaceholder: 'delivery, tracking, late',
      required: true,
    },
    { key: 'fallbackIntent', label: 'When nothing matches', type: 'text', placeholder: 'other' },
    { key: 'minConfidence', label: 'Minimum confidence (0–1)', type: 'number', min: 0, max: 1, step: 0.05 },
  ],
  defaults: () => ({
    text: '{{trigger.message}}',
    intents: [
      { id: 'i1', key: 'question', value: 'how, what, when, why' },
      { id: 'i2', key: 'complaint', value: 'broken, angry, unhappy, bad' },
    ],
    fallbackIntent: 'other',
    minConfidence: 0,
  }),
  sampleOutput: (config) => ({ intent: rows(config.intents)[0]?.key ?? 'other', confidence: 0.9, matchedKeywords: [], fallback: false, simulated: true }),
  summary: (config) => truncate(rows(config.intents).map((r) => r.key).filter(Boolean).join(' · ') || 'No intents', 44),
  async execute(ctx) {
    const text = stringify(ctx.config.text);
    if (!text.trim()) throw new Error('"Text to classify" resolved to an empty value');
    const intents = rows(ctx.config.intents)
      .filter((r) => r.key)
      .map((r) => ({ intent: r.key, keywords: String(r.value).split(',') }));
    await ctx.wait(300);
    const result = classifyIntent(text, intents, str(ctx.config.fallbackIntent, 'other') || 'other', num(ctx.config.minConfidence, 0));
    return {
      output: { ...result, text, simulated: true } as unknown as JsonObject,
      decision: `Intent "${result.intent}" (${Math.round(result.confidence * 100)}% confidence${result.fallback ? ', fallback' : ''})`,
    };
  },
};

export const knowledgeLookup: NodeDefinition = {
  type: 'knowledgeLookup',
  category: 'ai',
  label: 'Knowledge Lookup',
  description: 'Finds the most relevant articles in a built-in sample knowledge base.',
  icon: BookOpenText,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'query', label: 'Search for', type: 'expression', placeholder: '{{trigger.message}}', required: true },
    {
      key: 'knowledgeBase',
      label: 'Knowledge base',
      type: 'select',
      options: Object.entries(KNOWLEDGE_BASES).map(([value, kb]) => ({ value, label: kb.label })),
    },
    { key: 'topK', label: 'Number of results', type: 'number', min: 1, max: 10 },
    { key: 'minScore', label: 'Minimum relevance (0–1)', type: 'number', min: 0, max: 1, step: 0.05 },
  ],
  defaults: () => ({ query: '{{trigger.message}}', knowledgeBase: 'support', topK: 3, minScore: 0.1 }),
  sampleOutput: () => ({ results: [{ id: 'KB-101', title: 'Article title', snippet: 'Article text', score: 0.8 }], topResult: { id: 'KB-101', title: 'Article title', snippet: 'Article text', score: 0.8 }, count: 1, simulated: true }),
  summary: (config) => KNOWLEDGE_BASES[str(config.knowledgeBase as JsonValue)]?.label ?? 'Knowledge base',
  async execute(ctx) {
    const query = stringify(ctx.config.query);
    await ctx.wait(300);
    const results = lookupArticles(query, str(ctx.config.knowledgeBase, 'support'), num(ctx.config.topK, 3), num(ctx.config.minScore, 0.1));
    return {
      output: { query, results: results as unknown as JsonValue, topResult: (results[0] ?? null) as unknown as JsonValue, count: results.length, simulated: true },
      decision: results.length ? `Best match: ${results[0].id} "${results[0].title}" (${results[0].score})` : 'No relevant articles found',
    };
  },
};

export const aiAgent: NodeDefinition = {
  type: 'aiAgent',
  category: 'ai',
  label: 'AI Agent',
  description: 'Drafts a reply from instructions and context. Simulated with deterministic templates.',
  icon: Bot,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'instructions', label: 'Instructions', type: 'textarea', placeholder: 'You are a helpful support agent…', required: true },
    { key: 'message', label: 'User message', type: 'expression', placeholder: '{{trigger.message}}', required: true },
    { key: 'context', label: 'Context', type: 'expression', placeholder: '{{nodes.knowledge_lookup.output.results}}' },
    { key: 'customerName', label: 'Customer name', type: 'expression', placeholder: '{{trigger.customer.name}}' },
    {
      key: 'tone',
      label: 'Tone',
      type: 'select',
      options: [
        { value: 'friendly', label: 'Friendly' },
        { value: 'formal', label: 'Formal' },
        { value: 'concise', label: 'Concise' },
      ],
    },
  ],
  defaults: () => ({ instructions: 'Answer the customer using only the provided context.', message: '{{trigger.message}}', context: '', customerName: '', tone: 'friendly' }),
  sampleOutput: () => ({ reply: 'Hi there, …', sources: [], grounded: true, words: 42, model: 'flow-sim-agent-1 (simulated)', simulated: true }),
  summary: (config) => `${str(config.tone as JsonValue, 'friendly')} tone`,
  async execute(ctx) {
    const message = stringify(ctx.config.message);
    if (!message.trim()) throw new Error('"User message" resolved to an empty value');
    await ctx.wait(500);
    const result = agentRespond({
      instructions: str(ctx.config.instructions),
      message,
      context: ctx.config.context,
      tone: str(ctx.config.tone, 'friendly'),
      customerName: stringify(ctx.config.customerName),
    });
    return { output: { ...result, simulated: true }, decision: result.grounded ? `Grounded reply using ${(result.sources as string[]).join(', ')}` : 'No context: escalation reply' };
  },
};

export const textExtraction: NodeDefinition = {
  type: 'textExtraction',
  category: 'ai',
  label: 'Text Extraction',
  description: 'Pulls emails, phone numbers, order numbers, amounts, dates and names out of text.',
  icon: ScanText,
  simulated: true,
  inputs: 1,
  outputs: OUT,
  fields: [
    { key: 'text', label: 'Text', type: 'expression', placeholder: '{{trigger.message}}', required: true },
    ...Object.entries(EXTRACTORS).map(([key, e]) => ({ key: `extract_${key}`, label: `Find ${e.label.toLowerCase()}`, type: 'boolean' as const })),
  ],
  defaults: () => ({ text: '{{trigger.message}}', ...Object.fromEntries(Object.keys(EXTRACTORS).map((k) => [`extract_${k}`, true])) }),
  sampleOutput: () => ({ fields: Object.fromEntries(Object.keys(EXTRACTORS).map((k) => [k, null])), found: 0, simulated: true }),
  summary: (config) => {
    const on = Object.keys(EXTRACTORS).filter((k) => config[`extract_${k}`] !== false);
    return truncate(`Find ${on.join(', ')}`, 44);
  },
  async execute(ctx) {
    const text = stringify(ctx.config.text);
    await ctx.wait(250);
    const fields: JsonObject = {};
    for (const [key, extractor] of Object.entries(EXTRACTORS)) {
      if (!bool(ctx.config[`extract_${key}`], true)) continue;
      fields[key] = extractor.extract(text);
    }
    const found = Object.values(fields).filter((v) => v !== null).length;
    return { output: { fields, found, simulated: true }, decision: `Found ${found} of ${Object.keys(fields).length} fields` };
  },
};

export const aiNodes = [intentClassification, knowledgeLookup, aiAgent, textExtraction];
