/**
 * Registers every built-in node type. To add a node type, create a
 * NodeDefinition and add it to one of these lists (or register it here).
 */
import { actionNodes } from './definitions/actions';
import { aiNodes } from './definitions/ai';
import { dataNodes } from './definitions/data';
import { logicNodes } from './definitions/logic';
import { triggerNodes } from './definitions/triggers';
import { registerNode } from './registry';

for (const def of [...triggerNodes, ...logicNodes, ...dataNodes, ...actionNodes, ...aiNodes]) registerNode(def);

export * from './registry';
export type * from './types';
