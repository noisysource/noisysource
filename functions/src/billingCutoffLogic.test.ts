import { describe, it, expect } from "vitest";
import { CUTOFF_PROJECTS, planCutoff } from "./billingCutoffLogic";

describe("planCutoff", () => {
  it("does nothing under the line", () => {
    expect(planCutoff({ budgetDisplayName: "cap:noisysource-prod", costAmount: 19.99, budgetAmount: 20 })).toEqual({ kind: "none" });
    expect(planCutoff({ budgetDisplayName: "NoisySource Central Billing spend cap (€50)", costAmount: 30, budgetAmount: 50 })).toEqual({ kind: "none" });
    expect(planCutoff({ costAmount: 5, budgetAmount: 0 })).toEqual({ kind: "none" });
  });

  it("cuts off one project at its own cap", () => {
    expect(planCutoff({ budgetDisplayName: "cap:noisysource-prod", costAmount: 20, budgetAmount: 20 }))
      .toEqual({ kind: "project", projects: ["noisysource-prod"] });
  });

  it("ignores a project budget for a project not on the list", () => {
    expect(planCutoff({ budgetDisplayName: "cap:someone-else", costAmount: 99, budgetAmount: 20 })).toEqual({ kind: "none" });
  });

  it("cuts off every project at the combined cap, this one last", () => {
    const plan = planCutoff({ budgetDisplayName: "NoisySource Central Billing spend cap (€50)", costAmount: 51.2, budgetAmount: 50 });
    expect(plan).toEqual({ kind: "all", projects: [...CUTOFF_PROJECTS] });
    expect(CUTOFF_PROJECTS[CUTOFF_PROJECTS.length - 1]).toBe("kidclub-dev");
  });
});
