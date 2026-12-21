import { describe, expect, it } from "vitest";
import {
  EMPTY_ACTIVATION_FACTS,
  computeActivationState,
  type ActivationFacts,
} from "./activation";

function facts(overrides: Partial<ActivationFacts> = {}): ActivationFacts {
  return { ...EMPTY_ACTIVATION_FACTS, ...overrides };
}

describe("computeActivationState", () => {
  it("starts with four pending steps and a handle-first empty state", () => {
    const state = computeActivationState(facts());

    expect(state.steps.map((step) => step.id)).toEqual([
      "codeforces-handle",
      "platform-handles",
      "alerts",
      "agent-plan",
    ]);
    expect(state.steps.every((step) => step.done)).toBe(false);
    expect(state.steps.every((step) => step.cta.length > 0)).toBe(true);
    expect(state.completed).toBe(0);
    expect(state.total).toBe(4);
    expect(state.remaining).toBe(4);
    expect(state.percent).toBe(0);
    expect(state.allComplete).toBe(false);
    expect(state.hasCodeforcesHandle).toBe(false);
    expect(state.hasAnyHandle).toBe(false);
    expect(state.needsHandle).toBe(true);
    expect(state.alertsEnabled).toBe(false);
    expect(state.agentPlanGenerated).toBe(false);
  });

  it("links every step to its destination route", () => {
    const state = computeActivationState(facts());
    const byId = Object.fromEntries(state.steps.map((step) => [step.id, step]));

    expect(byId["codeforces-handle"].href).toBe("/profile#link-codeforces");
    expect(byId["codeforces-handle"].cta).toBe("Link Codeforces handle");
    expect(byId["platform-handles"].href).toBe("/profile#performance-handles");
    expect(byId["platform-handles"].cta).toBe("Add platform handle");
    expect(byId.alerts.href).toBe("/alerts");
    expect(byId.alerts.cta).toBe("Set up alerts");
    expect(byId["agent-plan"].href).toBe("/agent");
    expect(byId["agent-plan"].cta).toBe("Generate agent plan");
  });

  it("marks both handle steps done when a Codeforces handle is linked", () => {
    const state = computeActivationState(facts({ cfHandle: "tourist" }));

    expect(state.steps[0].done).toBe(true);
    expect(state.steps[1].done).toBe(true);
    expect(state.steps[2].done).toBe(false);
    expect(state.steps[3].done).toBe(false);
    expect(state.steps[0].cta).toBe("Review Codeforces handle");
    expect(state.steps[1].cta).toBe("Review platform handles");
    expect(state.completed).toBe(2);
    expect(state.remaining).toBe(2);
    expect(state.percent).toBe(50);
    expect(state.hasCodeforcesHandle).toBe(true);
    expect(state.hasAnyHandle).toBe(true);
    expect(state.needsHandle).toBe(false);
  });

  it("treats a saved Codeforces platform handle as a linked Codeforces handle", () => {
    const state = computeActivationState(
      facts({ codeforcesPlatformHandle: "  Benq  ", platformHandleCount: 1 })
    );

    expect(state.steps[0].done).toBe(true);
    expect(state.steps[1].done).toBe(true);
    expect(state.completed).toBe(2);
    expect(state.percent).toBe(50);
    expect(state.needsHandle).toBe(false);
  });

  it("marks only the platform handle step for a non-Codeforces handle", () => {
    const state = computeActivationState(facts({ platformHandleCount: 1 }));

    expect(state.steps[0].done).toBe(false);
    expect(state.steps[1].done).toBe(true);
    expect(state.steps[2].done).toBe(false);
    expect(state.steps[3].done).toBe(false);
    expect(state.completed).toBe(1);
    expect(state.remaining).toBe(3);
    expect(state.percent).toBe(25);
    expect(state.hasCodeforcesHandle).toBe(false);
    expect(state.hasAnyHandle).toBe(true);
    expect(state.needsHandle).toBe(false);
  });

  it("counts confirmed alert subscriptions and push subscriptions for the alerts step", () => {
    const confirmedEmail = computeActivationState(
      facts({ confirmedAlertSubscriptions: 1 })
    );
    expect(confirmedEmail.steps[2].done).toBe(true);
    expect(confirmedEmail.steps[2].cta).toBe("Review alerts");
    expect(confirmedEmail.alertsEnabled).toBe(true);
    expect(confirmedEmail.completed).toBe(1);

    const push = computeActivationState(facts({ pushSubscriptions: 2 }));
    expect(push.steps[2].done).toBe(true);
    expect(push.alertsEnabled).toBe(true);

    const pending = computeActivationState(facts());
    expect(pending.steps[2].done).toBe(false);
    expect(pending.alertsEnabled).toBe(false);
  });

  it("marks the agent step done when a plan run exists", () => {
    const state = computeActivationState(
      facts({ cfHandle: "tourist", confirmedAlertSubscriptions: 1, agentRuns: 1 })
    );

    expect(state.steps.every((step) => step.done)).toBe(true);
    expect(state.steps[3].cta).toBe("Open Agent Core");
    expect(state.agentPlanGenerated).toBe(true);
    expect(state.completed).toBe(4);
    expect(state.remaining).toBe(0);
    expect(state.percent).toBe(100);
    expect(state.allComplete).toBe(true);
  });

  it("handles a completed setup with every signal present", () => {
    const state = computeActivationState(
      facts({
        cfHandle: "tourist",
        codeforcesPlatformHandle: "tourist",
        platformHandleCount: 2,
        confirmedAlertSubscriptions: 1,
        pushSubscriptions: 1,
        agentRuns: 3,
      })
    );

    expect(state.allComplete).toBe(true);
    expect(state.completed).toBe(4);
    expect(state.total).toBe(4);
    expect(state.percent).toBe(100);
    expect(state.needsHandle).toBe(false);
  });

  it("normalizes blank handles and invalid counts without throwing", () => {
    const blank = computeActivationState(
      facts({ cfHandle: "   ", codeforcesPlatformHandle: "" })
    );
    expect(blank.hasCodeforcesHandle).toBe(false);
    expect(blank.needsHandle).toBe(true);
    expect(blank.steps[0].cta).toBe("Link Codeforces handle");

    const weird = computeActivationState({
      cfHandle: null,
      codeforcesPlatformHandle: null,
      platformHandleCount: Number.NaN,
      confirmedAlertSubscriptions: -2,
      pushSubscriptions: Number.POSITIVE_INFINITY,
      agentRuns: -0.5,
    });
    expect(weird.completed).toBe(0);
    expect(weird.percent).toBe(0);
    expect(weird.needsHandle).toBe(true);
  });

  it("accepts missing facts as an empty activation state", () => {
    for (const input of [undefined, null, {}]) {
      const state = computeActivationState(input);
      expect(state.completed).toBe(0);
      expect(state.total).toBe(4);
      expect(state.needsHandle).toBe(true);
    }
  });
});
