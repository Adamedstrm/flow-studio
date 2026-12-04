import { createContext, useContext } from 'react';
import type { ExpressionScope } from '../../engine/expressions';
import type { VariableGroup } from '../../lib/variables';

export interface FieldContextValue {
  groups: VariableGroup[];
  itemGroups: VariableGroup[];
  scope: ExpressionScope | null;
}

export const FieldContext = createContext<FieldContextValue>({ groups: [], itemGroups: [], scope: null });

export function useFieldContext() {
  return useContext(FieldContext);
}
