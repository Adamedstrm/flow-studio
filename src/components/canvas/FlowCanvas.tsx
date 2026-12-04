import { Background, BackgroundVariant, MiniMap, Panel, ReactFlow, useReactFlow, useViewport, type FinalConnectionState, type IsValidConnection, type NodeChangeset, type EdgeChangeset } from '@xyflow/react';
import { Maximize, Minus, MousePointerClick, Plus } from 'lucide-react';
import { useCallback, useMemo, type DragEvent } from 'react';
import { categoryMeta, getNodeDefinition } from '../../nodes/registry';
import { useEditor } from '../../store/editorStore';
import { isActive, useDisplayedRun, useRuns } from '../../store/runStore';
import { toast } from '../../store/toastStore';
import type { NodeType, ValidationIssue } from '../../types/workflow';
import { IconButton } from '../ui/Button';
import { FlowEdge, type FlowEdgeType } from './FlowEdge';
import { FlowNode, type FlowNodeType } from './FlowNode';

export const DRAG_MIME = 'application/x-flowstudio-node';
const NODE_WIDTH = 236;

const nodeTypes = { flow: FlowNode };
const edgeTypes = { flow: FlowEdge };

export function FlowCanvas({ issues }: { issues: ValidationIssue[] }) {
  const workflow = useEditor((s) => s.workflow)!;
  const selectedNodeIds = useEditor((s) => s.selectedNodeIds);
  const selectedEdgeIds = useEditor((s) => s.selectedEdgeIds);
  const measured = useEditor((s) => s.measured);
  const { moveNodes, setMeasured, setNodeSelected, setEdgeSelected, canConnect, connect, addNode, clearSelection } = useEditor.getState();
  const run = useDisplayedRun();
  const active = isActive(run);
  const rf = useReactFlow();

  const issuesByNode = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const i of issues) {
      if (i.severity !== 'error' || !i.nodeId) continue;
      map.set(i.nodeId, [...(map.get(i.nodeId) ?? []), i.message]);
    }
    return map;
  }, [issues]);
  const invalidEdges = useMemo(() => new Set(issues.filter((i) => i.edgeId && i.severity === 'error').map((i) => i.edgeId!)), [issues]);

  const execCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of run?.steps ?? []) counts.set(s.nodeId, (counts.get(s.nodeId) ?? 0) + 1);
    return counts;
  }, [run]);

  const nodes: FlowNodeType[] = useMemo(
    () =>
      workflow.nodes.map((n) => ({
        id: n.id,
        type: 'flow' as const,
        position: n.position,
        selected: selectedNodeIds.includes(n.id),
        measured: measured[n.id],
        data: { node: n, status: run?.nodeStatus[n.id], issues: issuesByNode.get(n.id) ?? [], executions: execCounts.get(n.id) ?? 0 },
      })),
    [workflow.nodes, selectedNodeIds, measured, run, issuesByNode, execCounts],
  );

  const edges: FlowEdgeType[] = useMemo(
    () =>
      workflow.edges.map((e) => ({
        id: e.id,
        type: 'flow' as const,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
        selected: selectedEdgeIds.includes(e.id),
        data: { status: run?.edgeStatus[e.id], live: active, invalid: invalidEdges.has(e.id) },
      })),
    [workflow.edges, selectedEdgeIds, run, active, invalidEdges],
  );

  const onNodesChange = useCallback(
    (changes: NodeChangeset<FlowNodeType>) => {
      const positions: Array<{ id: string; position: { x: number; y: number } }> = [];
      let sawPosition = false;
      let dragging = false;
      for (const change of changes) {
        if (change.type === 'position') {
          sawPosition = true;
          dragging = dragging || !!change.dragging;
          if (change.position) positions.push({ id: change.id, position: change.position });
        } else if (change.type === 'dimensions' && change.dimensions) {
          setMeasured(change.id, change.dimensions);
        } else if (change.type === 'select') {
          setNodeSelected(change.id, change.selected);
        }
      }
      if (sawPosition) moveNodes(positions, dragging);
    },
    [moveNodes, setMeasured, setNodeSelected],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<FlowEdgeType>) => {
      for (const change of changes) if (change.type === 'select') setEdgeSelected(change.id, change.selected);
    },
    [setEdgeSelected],
  );

  const isValidConnection: IsValidConnection<FlowEdgeType> = useCallback(
    (c) => canConnect({ source: c.source, target: c.target, sourceHandle: c.sourceHandle ?? null, targetHandle: c.targetHandle ?? null }).ok,
    [canConnect],
  );

  const onConnectEnd = useCallback(
    (_e: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid !== false || !state.fromNode || !state.toNode) return;
      const fromIsSource = state.fromHandle?.type !== 'target';
      const params = fromIsSource
        ? { source: state.fromNode.id, sourceHandle: state.fromHandle?.id ?? null, target: state.toNode.id, targetHandle: state.toHandle?.id ?? null }
        : { source: state.toNode.id, sourceHandle: state.toHandle?.id ?? null, target: state.fromNode.id, targetHandle: state.fromHandle?.id ?? null };
      const { reason } = canConnect(params);
      if (reason) toast({ tone: 'info', title: 'Can’t connect these steps', message: reason });
    },
    [canConnect],
  );

  const onDrop = useCallback(
    (e: DragEvent) => {
      const type = e.dataTransfer.getData(DRAG_MIME) as NodeType;
      if (!type || !getNodeDefinition(type)) return;
      e.preventDefault();
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(type, { x: p.x - NODE_WIDTH / 2, y: p.y - 30 });
    },
    [rf, addNode],
  );

  const onNodeClick = useCallback((_e: unknown, node: FlowNodeType) => {
    const runs = useRuns.getState();
    const shown = runs.viewRunId ? runs.history.find((r) => r.id === runs.viewRunId) : (runs.liveRun ?? runs.history[0]);
    const step = shown?.steps.filter((s) => s.nodeId === node.id).at(-1);
    runs.selectStep(step?.id ?? null);
  }, []);

  return (
    <div className="relative h-full w-full" data-testid="canvas">
      <ReactFlow<FlowNodeType, FlowEdgeType>
        key={workflow.id}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={(c) => connect({ source: c.source, target: c.target, sourceHandle: c.sourceHandle ?? null, targetHandle: c.targetHandle ?? null })}
        onConnectEnd={onConnectEnd}
        isValidConnection={isValidConnection}
        onDrop={onDrop}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(DRAG_MIME)) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onNodeClick={onNodeClick}
        onPaneClick={() => clearSelection()}
        deleteKeyCode={null}
        selectionKeyCode="Shift"
        multiSelectionKeyCode={['Meta', 'Control']}
        snapToGrid
        snapGrid={[10, 10]}
        fitView
        fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
        minZoom={0.2}
        maxZoom={2}
        connectionRadius={28}
        proOptions={{ hideAttribution: true }}
        forceColorMode="dark"
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="#2c3446" />
        <MiniMap<FlowNodeType>
          pannable
          zoomable
          position="bottom-right"
          nodeColor={(n) => {
            const def = getNodeDefinition(n.data.node.type);
            return def ? categoryMeta(def.category).color : '#555';
          }}
          nodeStrokeWidth={0}
          nodeBorderRadius={6}
          bgColor="var(--color-panel)"
          style={{ width: 168, height: 110 }}
          ariaLabel="Workflow overview"
        />
        <ZoomControls />
      </ReactFlow>
      {workflow.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="flex max-w-xs flex-col items-center text-center">
            <MousePointerClick className="text-faint" size={28} />
            <p className="mt-3 text-[14px] font-medium text-fg">Start with a trigger</p>
            <p className="mt-1 text-[13px] text-muted">Drag a trigger from the library onto the canvas, then connect the steps that should follow.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function ZoomControls() {
  const rf = useReactFlow();
  const { zoom } = useViewport();
  return (
    <Panel position="bottom-left" className="!m-3">
      <div className="flex items-center gap-0.5 rounded-xl border border-line bg-panel/95 p-1 shadow-lg backdrop-blur">
        <IconButton size="sm" label="Zoom out (−)" onClick={() => rf.zoomOut({ duration: 150 })}>
          <Minus size={15} />
        </IconButton>
        <button type="button" className="w-12 text-center text-[12px] text-muted tabular-nums hover:text-fg" onClick={() => rf.zoomTo(1, { duration: 150 })} title="Reset zoom to 100%">
          {Math.round(zoom * 100)}%
        </button>
        <IconButton size="sm" label="Zoom in (+)" onClick={() => rf.zoomIn({ duration: 150 })}>
          <Plus size={15} />
        </IconButton>
        <span className="mx-0.5 h-4 w-px bg-line" />
        <IconButton size="sm" label="Fit workflow to screen (F)" onClick={() => rf.fitView({ padding: 0.25, maxZoom: 1, duration: 250 })}>
          <Maximize size={14} />
        </IconButton>
      </div>
    </Panel>
  );
}
