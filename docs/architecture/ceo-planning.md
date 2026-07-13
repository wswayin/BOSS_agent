# CEO Planning

## Purpose

`ceoPlanner` converts a Boss natural-language goal into a validated `TaskRunPlan`.

This is the V1 planning boundary before orchestration. It gives the desktop app and model-backed planner a stable contract: produce a plan, validate it, then pass it to `CEOOrchestrator`.

## Boundary

In scope:

- accept a `BossTaskRequest`
- infer simple planning signals from the goal
- start formal task plans with CEO intake before Product Manager, Developer, QA & Delivery, or HR work
- route greetings and lightweight conversation to a direct CEO response without Developer work
- create staged work for Product Manager, HR, Developer, and QA & Delivery
- optionally request a model-drafted TaskRunPlan JSON document
- validate stage IDs, work item IDs, role availability, acceptance criteria, and QA coverage
- reject invalid model drafts and fall back to deterministic planning by default
- keep HR requests as proposals that still require Boss approval

Out of scope:

- dispatching work items
- executing tools
- approving high-risk actions
- registering HR-created agents directly

## Planning Flow

```text
BossTaskRequest
  -> inferPlanSignals()
  -> TaskRunPlan draft
  -> validateTaskRunPlan()
  -> CEOOrchestrator.runPlan()
```

Optional live model planning:

```text
BossTaskRequest
  -> deterministic signal inference
  -> model-drafted TaskRunPlan JSON
  -> parse JSON object
  -> validateTaskRunPlan()
  -> accept model draft or deterministic fallback
  -> CEOOrchestrator.runPlan()
```

The model planner uses the same model adapter boundary as employee runs, but passes no tools. A model response that requests a tool, returns non-JSON text, assigns unavailable roles, omits required fields, or fails validation is not accepted as the final plan. By default, the caller receives a deterministic fallback plan plus `modelDraftIssues` describing why the model draft was rejected.

The Electron desktop explicitly sets `allowDeterministicFallback: false` for user task runs. Invalid or unavailable Provider planning therefore fails visibly instead of silently substituting an offline plan.

Every accepted plan must start with a CEO-assigned work item. For formal tasks this is `stage_ceo_intake`; for greetings or lightweight conversation this is `stage_ceo_response`.

## Default Stages

- `stage_ceo_response`: CEO responds directly to greetings or lightweight conversation and does not request command approval.
- `stage_ceo_intake`: CEO receives the Boss request first, acknowledges/routes the goal, and only then dispatches employee work.
- `stage_planning`: Product Manager writes requirements, acceptance criteria, risks, and recommended roles.
- `stage_governance`: HR drafts agent or capability proposals when the goal clearly requests new roles, tools, MCP servers, skills, or plugins.
- `stage_build`: Developer implements deliverables when implementation is needed.
- `stage_delivery`: QA & Delivery runs review before preparing the delivery package.

## Validation Rules

Planner validation returns structured issues instead of throwing for invalid plans.

Errors include:

- missing plan, stage, or work item text fields
- duplicate stage IDs or work item IDs
- unavailable assigned execution roles
- empty work item acceptance criteria
- plans that do not start with a CEO work item

Warnings include:

- plans that do not include QA & Delivery review

## Current Files

- `src/orchestrator/ceoPlanner.ts`
- `scripts/smoke-ceo-planner.ts`
- `electron/desktopTaskRuntime.ts`

Run:

```bash
npm.cmd run smoke:ceo-planner
```
