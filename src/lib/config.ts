import type { ConditionGroup, JsonValue, KeyValueRow, NodeConfig } from '../types/workflow';
import { uid } from './ids';

export function str(value: JsonValue | undefined, fallback = ''): string {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export function num(value: JsonValue | undefined, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function bool(value: JsonValue | undefined, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

export function rows(value: unknown): KeyValueRow[] {
  return Array.isArray(value) ? (value as KeyValueRow[]).filter((r) => r && typeof r === 'object') : [];
}

export function kv(entries: Array<[string, string]>): KeyValueRow[] {
  return entries.map(([key, value]) => ({ id: uid('kv_'), key, value }));
}

export function group(value: unknown): ConditionGroup {
  if (value && typeof value === 'object' && !Array.isArray(value) && 'conditions' in value) {
    const g = value as ConditionGroup;
    return { combinator: g.combinator === 'or' ? 'or' : 'and', conditions: Array.isArray(g.conditions) ? g.conditions : [] };
  }
  return { combinator: 'and', conditions: [] };
}

export function isObject(value: unknown): value is Record<string, JsonValue> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function cfgString(config: NodeConfig, key: string): string {
  const v = config[key];
  return typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v);
}

export function truncate(text: string, max = 48): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
