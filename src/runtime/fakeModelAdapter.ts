import type { ModelAdapter, ModelStep, ModelStepInput } from "./events.ts";

export class ScriptedModelAdapter implements ModelAdapter {
  readonly id: string;
  private readonly script: ModelStep[];

  constructor(id: string, script: ModelStep[]) {
    this.id = id;
    this.script = script;
  }

  async nextStep(input: ModelStepInput): Promise<ModelStep> {
    const modelRequestCount = input.events.filter((event) => event.type === "model.requested").length;
    const step = this.script[modelRequestCount - 1];

    if (!step) {
      return {
        type: "final",
        content: "No additional scripted model steps were available."
      };
    }

    return step;
  }
}
