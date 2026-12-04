# Flow Studio

**Build. Connect. Automate.**

Flow Studio is a browser-based visual workflow builder in the spirit of n8n, Make and Power Automate. You drag steps onto a canvas, connect them, configure each one, and run the workflow with a real local execution engine. Everything runs in your browser: there is no backend, no account and no API key, and no workflow ever contacts an external service. Emails, tickets, HTTP calls, approvals and AI steps are **simulated** and clearly labelled as such.

![Order approval workflow after a run](docs/editor.png)

## Features

**Editor**
- Drag steps from a categorised, searchable library (or click to add); collapse the library for more room
- Move, multi-select (Shift-drag), duplicate, copy/paste and delete steps
- Connect output handles to inputs with curved connections that follow the nodes; branch outputs (True/False, Switch cases, Approved/Rejected, Loop item/done) are labelled
- Zoom, pan, fit to screen, dotted grid and minimap
- Undo/redo (typing is grouped into single steps), keyboard shortcuts (press `?`)
- Invalid connections are refused with a reason: into a trigger, duplicate, or one that would create a circle

**Configuration**
- Text, number, dropdown, switch, JSON, key/value and condition editors
- `{{expressions}}` in any text field, a variable picker listing the outputs of earlier steps (real values from the last run, or example values before the first run), and a live "Last run:" preview of what an expression resolves to
- Per-step reference keys, notes and an on/off switch (a step that is off passes its input through)

**Execution**
- Validates first: missing trigger, missing required settings, invalid JSON, bad expressions, invalid or circular connections, duplicate keys, unreachable steps, references to steps that do not run earlier
- Runs steps in connection order, passing JSON between them, following only the branches that were chosen; skipped branches are shown as skipped
- Statuses: idle, running, success, failed, skipped, awaiting approval — on the canvas and in the log
- Pause, resume and stop; approvals wait for you to approve or reject in the run panel
- Limits: 1 000 step executions per run, a per-loop iteration limit, and validation that blocks circular connections
- Execution log with execution ID, status, start/end time, duration, per-step timing, input, output, resolved settings, errors and branch decisions; click a step on the canvas to inspect its data
- Execution history (25 runs per workflow), click any run to replay its highlighting on the canvas

**Management**
- Workflow overview with schematic previews, last-run status, rename, duplicate, delete and export
- Import/export as JSON with validation before anything is loaded
- Autosave to `localStorage` with a visible save status
- Six ready-to-run templates

## Templates

| Template | What it shows |
| --- | --- |
| **Order approval** | Orders above 5 000 SEK go through *Require Approval*; smaller orders bypass it and go straight to *Process order* |
| **Customer service routing** | *Intent Classification* → *Switch* → Economy / Delivery / Returns / General ticket |
| **Refund processing** | Validate the amount → approval required above 1 000 SEK → *Update Record* → *Send Notification* |
| **Lead qualification** | *Math Operation* scores the lead → *IF* qualified (AND conditions) → create CRM opportunity → welcome email; otherwise nurture |
| **AI knowledge assistant** | Classify intent → *Knowledge Lookup* → *AI Agent* drafts a grounded reply → *Return Response* |
| **Low stock purchase requests** | *Scheduled Trigger* → *Filter* products below reorder point → *Loop* → one purchase request per product → summary |

All people, companies and orders are fictional. AI steps are deterministic: the same input always gives the same result.

## Node library

| Category | Steps |
| --- | --- |
| Triggers | Manual Trigger, Webhook Trigger*, Scheduled Trigger*, Event Trigger* |
| Logic | IF / ELSE, Switch, Filter, Delay*, Merge, Loop |
| Data | Set Variable, Transform Data, JSON Parser, Math Operation, Text Formatter |
| Actions | HTTP Request*, Send Email*, Send SMS*, Create Ticket*, Update Record*, Send Notification*, Require Approval*, Return Response |
| AI | AI Agent*, Intent Classification*, Knowledge Lookup*, Text Extraction* |

\* Simulated. HTTP Request returns the mock status and body you configure; it never calls `fetch`.

## Expressions

Expressions are written between double braces and can be mixed with text:

```text
{{trigger.order.total}}
{{trigger.customer.email}}
{{nodes.classify_intent.output.intent}}
Order {{trigger.order.id}} totals {{trigger.order.total}} SEK
```

| Root | Meaning |
| --- | --- |
| `trigger` | Output of the trigger that started the run |
| `input` | Output of the step connected to this one |
| `nodes.<key>.output` | Output of any earlier step (`<key>` is the step's reference key) |
| `vars.<name>` | Values stored by *Set Variable* |
| `loop.item`, `loop.index`, `loop.count` | Inside a Loop body |
| `item` | The list item being checked by *Filter* |

Paths support `a.b.c`, `items[0]`, `items[-1]` and `items.length`. Filters: `upper`, `lower`, `trim`, `round:2`, `default:"n/a"`, `length`, `json`, `number`, `string`, `first`, `last` — e.g. `{{trigger.customer.name | trim | upper}}`.

A field that contains only one expression keeps the value's type (a number stays a number, a list stays a list). In JSON fields you can quote an expression (`"total": "{{trigger.order.total}}"`) or leave it bare (`"tags": {{trigger.tags}}`); both keep the original type.

Expressions are resolved by walking object properties. Nothing is ever evaluated as code: there is no `eval`, no `new Function`, and filters come from a fixed list.

## Getting started

Requires Node.js 20.19+ (22 recommended).

```bash
npm install
```

```bash
npm run dev
```

Then open the URL Vite prints. The first visit adds two example workflows.

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server at `/` |
| `npm run build` | Type-check and build for production (base path `/flow-studio/`) |
| `npm run preview` | Serve the production build |
| `npm run verify:dist` | Check that `dist/` is a deployable build for `/flow-studio/` |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run typecheck` | TypeScript strict check |
| `npm run test:e2e` | Builds for `/flow-studio/`, serves it and runs browser checks with Playwright |

`npm run test:e2e` needs Playwright and Chromium available to Node (`npm i -D playwright && npx playwright install chromium` if they are not installed globally).

## Deploying to GitHub Pages

`.github/workflows/deploy.yml` runs on every push to `main`: `npm ci`, the tests, `npm run build`, a check of the build output, and then it publishes **only the compiled `dist/` directory** to Pages.

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**. Do not use "Deploy from a branch": that serves the repository's source `index.html`, which loads `/src/main.tsx` and shows a blank page.
2. Push to `main` (or run the workflow manually from the Actions tab).

Production builds use the base path `/flow-studio/`, so asset URLs are correct for `https://<user>.github.io/flow-studio/`. Routing uses the URL hash (`#/workflows/<id>`), so deep links and reloads work without server rewrites. To build for another path, set `BASE_PATH`, e.g. `BASE_PATH=/ npm run build` for a custom domain.

`npm run verify:dist` checks that `dist/index.html` loads compiled JavaScript and CSS under `/flow-studio/assets/` (not `/src/main.tsx`) and that every referenced file exists; both workflows run it after building.

`.github/workflows/ci.yml` runs the tests, the sub-path build and the build check on pull requests.

## Architecture

```text
src/
  types/workflow.ts        Strict domain types: workflow, nodes, edges, config schema, runs, validation
  engine/
    expressions.ts         Variable resolution: paths, templates, filters, JSON quoting
    conditions.ts          Comparison operators and AND/OR groups
    graph.ts               Graph index, reachability, cycle detection, loop bodies, upstream nodes
    validation.ts          Static workflow validation (errors block a run, warnings do not)
    executor.ts            Execution engine: scheduling, branching, merge, loops, approvals, limits, pause/stop
  nodes/
    types.ts               NodeDefinition contract and execution context
    registry.ts            Node registry and categories
    definitions/*.ts       Built-in steps by category
    sim/ai.ts              Deterministic simulated AI and sample knowledge bases
  templates/index.ts       Prebuilt workflows
  io/importExport.ts       JSON export and validated import
  persistence/storage.ts   localStorage for workflows, run history and preferences
  store/                   Zustand stores: editor (history, selection, autosave), runs, toasts
  lib/                     IDs, config helpers, variable picker data, router, file helpers
  components/
    canvas/                React Flow canvas, custom node and edge
    config/                Configuration panel and field editors
    execution/             Execution log, step details, approvals, history, problems
    editor/                Editor page, top bar, node library, shortcuts
    overview/              Workflow management page and schematic previews
    ui/                    Buttons, dialogs, menus, toasts, JSON viewer, status badges
  test/                    Vitest suites
scripts/e2e.mjs            Browser checks (Playwright)
```

The engine, validation, persistence and import/export do not depend on React or React Flow, which is why they are tested in plain Node.

### Execution model

Data flows along connections as activations. When a step finishes it sends its output along the output handles it chose (for IF, only `true` or `false`) and a *skip* signal along the others. A step runs as soon as data reaches it and is marked skipped when every incoming connection was skipped. *Merge* waits until each incoming connection has delivered data or been skipped. A *Loop* runs the steps attached to its "Each item" output once per item as a sub-flow, then continues from "Done" with the collected results.

### Adding a node type

Create a `NodeDefinition` and register it; the engine, validation, configuration panel, library and variable picker pick it up automatically.

```ts
// src/nodes/definitions/data.ts
import { Hash } from 'lucide-react';
import type { NodeDefinition } from '../types';

export const countWords: NodeDefinition = {
  type: 'countWords',            // also add 'countWords' to NodeType in types/workflow.ts
  category: 'data',
  label: 'Count Words',
  description: 'Counts the words in a text.',
  icon: Hash,
  inputs: 1,
  outputs: [{ id: 'out' }],
  fields: [{ key: 'text', label: 'Text', type: 'expression', required: true }],
  defaults: () => ({ text: '{{input.text}}' }),
  sampleOutput: () => ({ words: 0 }),
  async execute(ctx) {
    const words = String(ctx.config.text ?? '').split(/\s+/).filter(Boolean).length;
    return { output: { words } };
  },
};
// then add it to `dataNodes` at the bottom of the file
```

Executors receive resolved configuration, the incoming data and a context with `resolve`, `log`, `setVariable`, `wait`, `requestApproval` and `runSubflow`. Return `branches` to choose which outputs receive data.

## Testing

- **Unit and integration (Vitest, 98 tests):** execution order, conditional branching (AND/OR, all operators), Switch and Merge, variable resolution and filters, node input/output, Filter/Loop, JSON fields, validation rules, import/export round-trips and rejection of bad files, persistence and history limits, error handling, approvals (approve, reject, stop while waiting, automatic decisions), pause/resume/stop, infinite-loop prevention (step limit, loop limit, cycle detection), and every template end to end, including its alternative branches.
- **Browser (Playwright, 15 checks):** served under `/flow-studio/`; drag a step from the library, connect handles, configure, run and inspect output; undo/redo; delete a connection with the keyboard; duplicate; blocked run with problems listed; autosave and reload via deep link; routing and approval templates; pause/resume/stop; export and re-import; invalid import rejected; no console errors.

## Data and privacy

Workflows, run history and preferences are stored in your browser's `localStorage` under keys starting with `flowstudio.`. Clearing site data removes them; export workflows you want to keep. Fonts are bundled, so the app makes no third-party requests.

## Known limitations and next steps

- Triggers are started manually. Webhook, schedule and event triggers simulate their payload; nothing listens for real events.
- One run at a time per editor; a run continues only while the editor stays open.
- A step inside a Loop body that is also connected from outside the loop only runs inside the loop (validation warns about this).
- Renaming a step's reference key does not rewrite expressions that use the old key.
- The editor is designed for desktop screens; there is no touch-optimised layout.
- Possible next iterations: sticky notes and groups on the canvas, expression autocomplete inside fields, per-step retry and error branches, sub-workflows, and a side-by-side diff between runs.
