import { describe, expect, it } from 'vitest';
import { extractReferences, getPath, parsePath, resolveDeep, resolveTemplate, setPath, validateTemplate, type ExpressionScope } from '../engine/expressions';

const scope: ExpressionScope = {
  trigger: { order: { total: 7450, id: 'SO-1', lines: [{ sku: 'A' }, { sku: 'B' }] }, customer: { email: 'a@example.se', name: '  astrid ' } },
  input: { amount: 12.345 },
  nodes: { classify_intent: { output: { intent: 'delivery', confidence: 0.9 } } },
  vars: { threshold: 5000 },
};

describe('variable resolution', () => {
  it('parses dotted and bracket paths', () => {
    expect(parsePath('order.lines[1].sku')).toEqual(['order', 'lines', '1', 'sku']);
    expect(parsePath('a["b c"].d')).toEqual(['a', 'b c', 'd']);
  });

  it('reads nested values and array lengths', () => {
    expect(getPath(scope.trigger, 'order.lines[1].sku')).toBe('B');
    expect(getPath(scope.trigger, 'order.lines.length')).toBe(2);
    expect(getPath(scope.trigger, 'order.missing.deep')).toBeUndefined();
    expect(getPath(scope.trigger, 'order.lines[-1].sku')).toBe('B');
  });

  it('keeps the raw type for a single expression', () => {
    expect(resolveTemplate('{{trigger.order.total}}', scope)).toBe(7450);
    expect(resolveTemplate('{{ trigger.order.lines }}', scope)).toEqual([{ sku: 'A' }, { sku: 'B' }]);
  });

  it('interpolates expressions inside text', () => {
    expect(resolveTemplate('Order {{trigger.order.id}} totals {{trigger.order.total}} SEK', scope)).toBe('Order SO-1 totals 7450 SEK');
    expect(resolveTemplate('Intent: {{nodes.classify_intent.output.intent}}', scope)).toBe('Intent: delivery');
  });

  it('resolves the documented example expressions', () => {
    expect(resolveTemplate('{{trigger.customer.email}}', scope)).toBe('a@example.se');
    expect(resolveTemplate('{{nodes.classify_intent.output.intent}}', scope)).toBe('delivery');
    expect(resolveTemplate('{{vars.threshold}}', scope)).toBe(5000);
  });

  it('returns null for missing single expressions and empty text when interpolated', () => {
    expect(resolveTemplate('{{trigger.nope}}', scope)).toBeNull();
    expect(resolveTemplate('x{{trigger.nope}}y', scope)).toBe('xy');
  });

  it('applies whitelisted filters', () => {
    expect(resolveTemplate('{{trigger.customer.name | trim | upper}}', scope)).toBe('ASTRID');
    expect(resolveTemplate('{{input.amount | round:2}}', scope)).toBe(12.35);
    expect(resolveTemplate('{{trigger.order.lines | length}}', scope)).toBe(2);
    expect(resolveTemplate('{{trigger.none | default:"n/a"}}', scope)).toBe('n/a');
    expect(() => resolveTemplate('{{trigger.order.id | exec}}', scope)).toThrow(/Unknown filter/);
  });

  it('never evaluates code', () => {
    expect(resolveTemplate('{{constructor.constructor}}', scope)).toBeNull();
    expect(resolveTemplate('{{trigger.__proto__}}', scope)).toBeNull();
    expect(resolveTemplate('{{1+1}}', scope)).toBeNull();
  });

  it('resolves deeply inside objects and arrays', () => {
    expect(resolveDeep({ a: ['{{trigger.order.id}}', { b: '{{vars.threshold}}' }] }, scope)).toEqual({ a: ['SO-1', { b: 5000 }] });
  });

  it('writes nested paths immutably', () => {
    const src = { a: { b: 1 } };
    const out = setPath(src, 'a.c.d', 2);
    expect(out).toEqual({ a: { b: 1, c: { d: 2 } } });
    expect(src).toEqual({ a: { b: 1 } });
  });

  it('validates template syntax and extracts references', () => {
    expect(validateTemplate('{{trigger.x')).toContain('Unbalanced {{ }} braces');
    expect(validateTemplate('{{ }}')).toContain('Empty expression {{ }}');
    expect(validateTemplate('{{trigger.x | nope}}')).toContain('Unknown filter "nope"');
    expect(validateTemplate('Hi {{trigger.name}}')).toEqual([]);
    expect(extractReferences('{{nodes.a.output}} and {{trigger.b | upper}}')).toEqual(['nodes.a.output', 'trigger.b']);
  });
});
