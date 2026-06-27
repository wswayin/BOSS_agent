# Personnel Architecture

## Organization

V1 uses a two-level company structure:

```text
Boss -> CEO -> Product Manager / Developer / QA & Delivery / HR
```

The Boss is the user and owns final authority. Agents can propose, execute, review, and package work, but the Boss approves new employees and high-risk capabilities.

## Role Responsibilities

### CEO
- Receives goals from the Boss.
- Coordinates planning, execution, review, and delivery.
- Assigns work items to specialist agents.
- Requests HR proposals when the current company lacks a capability.

### Product Manager
- Converts Boss goals into requirements and acceptance criteria.
- Produces staged plans and deliverable work items.
- Calls out missing decisions and scope changes.

### Developer
- Builds documents, technical plans, code, scripts, and other artifacts.
- Can support both general office deliverables and software development.
- Must use the permission engine for code writes, command execution, dependency installation, and workspace-sensitive operations.

### QA & Delivery
- Combines the V1 quality and delivery responsibilities.
- Runs `qualityReview()` before `prepareDelivery()`.
- Produces acceptance results, issue lists, risk level, delivery recommendation, delivery summary, and artifact references.
- Does not automatically send external communications in V1.

### HR
- Detects capability gaps.
- Creates `AgentCreationProposal` records that include prompts, tools, MCP servers, skills, plugins, and permission recommendations.
- Cannot register new employees or expand permissions without Boss approval.

## Agent Creation Flow

```text
CEO identifies capability gap
  -> HR drafts AgentCreationProposal
  -> CEO reviews the proposal for fit
  -> Boss approves or rejects
  -> approved proposal becomes EmployeeAgentProfile
```

This prevents uncontrolled self-expansion while still allowing the company to become configurable over time.

## Capability Model

- `Tool`: native app function such as workspace read, workspace write, document generation, or command request.
- `MCP Server`: external tool provider with schema-bound tools.
- `Skill`: reusable workflow instructions, references, scripts, or templates loaded when relevant.
- `Plugin`: installable capability package that can bundle skills, MCP configuration, adapters, or templates.

Every capability binding should record source, risk, and approval metadata before it is used by an agent.

## Implementation Notes

- The default registry lives in `config/default-agents.json`.
- Domain contracts live in `src/domain/personnel.ts`.
- HR proposal helper logic lives in `src/domain/hr.ts`.
- QA and Delivery are implemented by one role in V1 but remain separate functions in `src/domain/qaDelivery.ts`.
