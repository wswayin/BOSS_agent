# CEO Planning

## Purpose

`ceoPlanner` converts a Boss natural-language goal into a deterministic `TaskRunPlan`.

This is the V1 planning boundary before orchestration. It gives the desktop app and future live model planner a stable contract: produce a plan, validate it, then pass it to `CEOOrchestrator`.

## Boundary

In scope:

- accept a `BossTaskRequest`
- infer simple planning signals from the goal
- create staged work for Product Manager, HR, Developer, and QA & Delivery
- validate stage IDs, work item IDs, role availability, acceptance criteria, and QA coverage
- keep HR requests as proposals that still require Boss approval

Out of scope:

- calling a live model provider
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

## Default Stages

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

Warnings include:

- plans that do not include QA & Delivery review

## Current Files

- `src/orchestrator/ceoPlanner.ts`
- `scripts/smoke-ceo-planner.ts`

Run:

```bash
npm.cmd run smoke:ceo-planner
```
