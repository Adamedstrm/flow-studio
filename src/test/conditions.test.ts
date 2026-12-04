import { describe, expect, it } from 'vitest';
import { evaluateCondition, evaluateGroup } from '../engine/conditions';

describe('condition operators', () => {
  it.each([
    ['equals', 5000, '5000', true],
    ['equals', 'Delivery', 'Delivery', true],
    ['equals', true, 'true', true],
    ['notEquals', 'a', 'b', true],
    ['greaterThan', 7450, '5000', true],
    ['greaterThan', 5000, '5000', false],
    ['lessThan', '12', '100', true],
    ['greaterThanOrEqual', 70, '70', true],
    ['lessThanOrEqual', 71, '70', false],
    ['contains', 'Where is my parcel?', 'PARCEL', true],
    ['contains', ['a', 'b'], 'b', true],
    ['notContains', 'hello', 'xyz', true],
    ['isEmpty', '', undefined, true],
    ['isEmpty', [], undefined, true],
    ['isEmpty', null, undefined, true],
    ['isEmpty', 0, undefined, false],
    ['isNotEmpty', 'x', undefined, true],
    ['isNotEmpty', {}, undefined, false],
  ] as const)('%s(%j, %j) → %s', (op, left, right, expected) => {
    expect(evaluateCondition(left as never, op, right as never)).toBe(expected);
  });

  it('does not treat non-numeric strings as numbers in comparisons', () => {
    expect(evaluateCondition('abc', 'greaterThan', '5')).toBe(true); // lexicographic
    expect(evaluateCondition(null, 'greaterThan', '5')).toBe(false);
  });

  it('combines conditions with AND / OR', () => {
    const values: Record<string, number> = { a: 10, b: 1 };
    const conditions = [
      { id: '1', left: 'a', operator: 'greaterThan' as const, right: '5' },
      { id: '2', left: 'b', operator: 'greaterThan' as const, right: '5' },
    ];
    const resolve = (raw: string) => values[raw] ?? raw;
    expect(evaluateGroup({ combinator: 'and', conditions }, resolve).result).toBe(false);
    expect(evaluateGroup({ combinator: 'or', conditions }, resolve).result).toBe(true);
    expect(evaluateGroup({ combinator: 'and', conditions }, resolve).traces.map((t) => t.result)).toEqual([true, false]);
  });
});
