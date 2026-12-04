/**
 * Deterministic stand-ins for AI services. The same input always gives the
 * same output, so templates and tests are reproducible. No model is called.
 */
import type { JsonObject } from '../../types/workflow';

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((t) => t.length > 1);
}

/** Crude stemmer so "deliveries", "delivered" and "delivery" match. */
function stem(token: string): string {
  return token.replace(/(ies|ied|ing|ed|es|s|y)$/u, '');
}

export interface IntentSpec {
  intent: string;
  keywords: string[];
}

export interface IntentResult {
  intent: string;
  confidence: number;
  scores: Record<string, number>;
  matchedKeywords: string[];
  fallback: boolean;
}

export function classifyIntent(text: string, intents: IntentSpec[], fallbackIntent: string, minConfidence = 0): IntentResult {
  const tokens = tokenize(text);
  const stems = new Set(tokens.map(stem));
  const lowered = text.toLowerCase();
  const scores: Record<string, number> = {};
  const matched: Record<string, string[]> = {};
  for (const spec of intents) {
    let score = 0;
    matched[spec.intent] = [];
    for (const raw of spec.keywords) {
      const kw = raw.trim().toLowerCase();
      if (!kw) continue;
      const hit = kw.includes(' ') ? lowered.includes(kw) : stems.has(stem(kw));
      if (hit) {
        score += kw.includes(' ') ? 2 : 1;
        matched[spec.intent].push(kw);
      }
    }
    scores[spec.intent] = score;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const total = ranked.reduce((s, [, v]) => s + v, 0);
  const [bestIntent, bestScore] = ranked[0] ?? [fallbackIntent, 0];
  if (!bestScore) {
    return { intent: fallbackIntent, confidence: 0.35, scores, matchedKeywords: [], fallback: true };
  }
  const share = bestScore / total;
  const confidence = Math.round(Math.min(0.98, 0.55 + 0.3 * share + 0.05 * Math.min(bestScore, 3)) * 100) / 100;
  if (confidence < minConfidence) {
    return { intent: fallbackIntent, confidence, scores, matchedKeywords: matched[bestIntent], fallback: true };
  }
  return { intent: bestIntent, confidence, scores, matchedKeywords: matched[bestIntent], fallback: false };
}

export interface Article {
  id: string;
  title: string;
  tags: string[];
  content: string;
}

export const KNOWLEDGE_BASES: Record<string, { label: string; articles: Article[] }> = {
  support: {
    label: 'Customer support (Northwind Goods)',
    articles: [
      {
        id: 'KB-101',
        title: 'Delivery times and tracking',
        tags: ['delivery', 'shipping', 'tracking', 'late', 'parcel', 'package'],
        content:
          'Orders placed before 14:00 on weekdays ship the same day. Standard delivery within Sweden takes 1–3 business days. You can follow your parcel with the tracking link in your shipping confirmation email.',
      },
      {
        id: 'KB-102',
        title: 'Returning an item',
        tags: ['return', 'returns', 'exchange', 'send back', 'wrong size'],
        content:
          'You can return unused items within 30 days. Start a return from your order page to get a prepaid return label, then drop the parcel at any service point.',
      },
      {
        id: 'KB-103',
        title: 'When will I get my refund?',
        tags: ['refund', 'money back', 'reimbursement', 'returned', 'credit'],
        content:
          'Refunds are issued to the original payment method within 5 business days after we receive your return. Card refunds may take a further 2–3 days to show on your statement.',
      },
      {
        id: 'KB-104',
        title: 'Invoices, payments and billing',
        tags: ['invoice', 'payment', 'billing', 'charged', 'receipt', 'economy', 'pay'],
        content:
          'Invoices are due 30 days from the order date. You can download a copy of any invoice from your account. If you were charged twice, the duplicate authorisation is released automatically within 7 days.',
      },
      {
        id: 'KB-105',
        title: 'Damaged or missing items',
        tags: ['damaged', 'broken', 'missing', 'defect', 'complaint'],
        content:
          'If an item arrives damaged, send us a photo within 14 days and we will ship a replacement at no cost. Missing items are investigated with the carrier and resent within 2 business days.',
      },
      {
        id: 'KB-106',
        title: 'Changing the delivery address',
        tags: ['address', 'change', 'delivery', 'update'],
        content: 'You can change the delivery address until the order has shipped. After that, contact the carrier with your tracking number to redirect the parcel.',
      },
    ],
  },
  it: {
    label: 'Internal IT help',
    articles: [
      { id: 'IT-201', title: 'Resetting your password', tags: ['password', 'reset', 'login', 'locked'], content: 'Use the self-service portal to reset your password. Accounts unlock automatically 15 minutes after five failed attempts.' },
      { id: 'IT-202', title: 'Connecting to the VPN', tags: ['vpn', 'remote', 'connect', 'network'], content: 'Install the VPN client from the software centre and sign in with your work account. Choose the Stockholm gateway for the best speed.' },
      { id: 'IT-203', title: 'Ordering new hardware', tags: ['laptop', 'hardware', 'order', 'screen', 'monitor'], content: 'Hardware is ordered through the IT shop. Standard laptops are delivered within 5 business days after manager approval.' },
    ],
  },
};

export interface LookupResult {
  id: string;
  title: string;
  snippet: string;
  score: number;
}

export function lookupArticles(query: string, knowledgeBase: string, topK: number, minScore = 0.1): LookupResult[] {
  const kb = KNOWLEDGE_BASES[knowledgeBase] ?? KNOWLEDGE_BASES.support;
  const q = new Set(tokenize(query).map(stem));
  if (q.size === 0) return [];
  const scored = kb.articles.map((a) => {
    const title = tokenize(a.title).map(stem);
    const tags = a.tags.flatMap((t) => tokenize(t)).map(stem);
    const body = tokenize(a.content).map(stem);
    let raw = 0;
    for (const t of q) {
      if (tags.includes(t)) raw += 3;
      if (title.includes(t)) raw += 2;
      if (body.includes(t)) raw += 1;
    }
    const score = Math.round(Math.min(1, raw / (q.size * 3)) * 100) / 100;
    return { id: a.id, title: a.title, snippet: a.content, score };
  });
  return scored
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, Math.max(1, topK));
}

export interface AgentInput {
  instructions: string;
  message: string;
  context: unknown;
  tone: string;
  customerName: string;
}

function firstSentences(text: string, count: number): string {
  const parts = text.match(/[^.!?]+[.!?]+/g) ?? [text];
  return parts.slice(0, count).join(' ').trim();
}

function contextArticles(context: unknown): Array<{ id?: string; title?: string; snippet?: string }> {
  if (Array.isArray(context)) return context.filter((c) => c && typeof c === 'object') as Array<{ id?: string; title?: string; snippet?: string }>;
  if (context && typeof context === 'object') {
    const obj = context as Record<string, unknown>;
    if (Array.isArray(obj.results)) return contextArticles(obj.results);
    return [obj as { id?: string; title?: string; snippet?: string }];
  }
  if (typeof context === 'string' && context.trim()) return [{ snippet: context }];
  return [];
}

export function agentRespond(input: AgentInput): JsonObject {
  const articles = contextArticles(input.context);
  const name = input.customerName.trim().split(/\s+/)[0] ?? '';
  const greeting =
    input.tone === 'formal' ? `Dear ${name || 'customer'},` : input.tone === 'concise' ? '' : `Hi ${name || 'there'},`;
  const thanks = input.tone === 'concise' ? '' : input.tone === 'formal' ? 'Thank you for contacting us.' : 'Thanks for reaching out!';
  let answer: string;
  if (articles.length > 0 && articles[0].snippet) {
    answer = firstSentences(articles[0].snippet, input.tone === 'concise' ? 1 : 2);
  } else {
    answer = 'I could not find a matching answer in the knowledge base, so I have passed your question to a colleague who will reply within one business day.';
  }
  const closing = input.tone === 'concise' ? '' : input.tone === 'formal' ? 'Kind regards,\nNorthwind Goods Customer Service' : 'Let me know if there is anything else I can help with.';
  const reply = [greeting, [thanks, answer].filter(Boolean).join(' '), closing].filter(Boolean).join('\n\n');
  return {
    reply,
    sources: articles.map((a) => a.id ?? null).filter((x): x is string => typeof x === 'string'),
    grounded: articles.length > 0,
    words: reply.split(/\s+/).filter(Boolean).length,
    model: 'flow-sim-agent-1 (simulated)',
  };
}

export const EXTRACTORS: Record<string, { label: string; extract: (text: string) => string | number | null }> = {
  email: { label: 'Email address', extract: (t) => t.match(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/i)?.[0] ?? null },
  phone: { label: 'Phone number', extract: (t) => t.match(/\+?\d[\d\s-]{7,}\d/)?.[0].replace(/\s+/g, ' ').trim() ?? null },
  orderNumber: { label: 'Order number', extract: (t) => t.match(/\b(?:SO|ORD|INV)-?\d{3,}\b/i)?.[0].toUpperCase() ?? t.match(/order\s*(?:number|no\.?|#)?\s*:?\s*#?(\d{4,})/i)?.[1] ?? null },
  amount: {
    label: 'Amount',
    extract: (t) => {
      const m = t.match(/(\d{1,3}(?:[  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s*(?:SEK|kr|kronor|EUR|€|USD|\$)/i);
      if (!m) return null;
      return Number(`${m[1].replace(/[  ]/g, '')}${m[2] ? `.${m[2]}` : ''}`);
    },
  },
  date: { label: 'Date', extract: (t) => t.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] ?? t.match(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/)?.[0] ?? null },
  name: {
    label: 'Person name',
    extract: (t) =>
      t.match(/(?:my name is|i am|i'm|this is)\s+([A-ZÅÄÖ][\p{L}-]+(?:\s+[A-ZÅÄÖ][\p{L}-]+)?)/u)?.[1] ??
      t.match(/(?:regards|thanks|cheers|best),?\s*\n?\s*([A-ZÅÄÖ][\p{L}-]+(?:\s+[A-ZÅÄÖ][\p{L}-]+)?)/u)?.[1] ??
      null,
  },
};
