import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aiWorkerInstruction, canTransitionAIWorkItem, validateAIWorkItemInput } from "./ai-work-item.js";
describe("UPSHIFT AI workforce boundaries", () => {
  const valid = { type: "research", objective: "Assess supplied evidence for a defined buyer problem.", sourceMaterial: "Interview notes supplied by the user.", context: { advancement: false, learning: false, build: false } };
  it("accepts the three bounded worker types", () => {
    assert.equal(validateAIWorkItemInput(valid).ok, true);
    assert.equal(validateAIWorkItemInput({ ...valid, type: "creation" }).ok, true);
    assert.equal(validateAIWorkItemInput({ ...valid, type: "review" }).ok, true);
  });
  it("rejects unknown fields, worker types and implicit context permissions", () => {
    assert.equal(validateAIWorkItemInput({ ...valid, type: "autonomous_agent" }).ok, false);
    assert.equal(validateAIWorkItemInput({ ...valid, uid: "forged" }).ok, false);
    assert.equal(validateAIWorkItemInput({ ...valid, context: { build: true } }).ok, false);
  });
  it("bounds objectives and source material", () => {
    assert.equal(validateAIWorkItemInput({ ...valid, objective: "short" }).ok, false);
    assert.equal(validateAIWorkItemInput({ ...valid, sourceMaterial: "x".repeat(8001) }).ok, false);
  });
  it("requires explicit approval before an output is accepted", () => {
    assert.equal(canTransitionAIWorkItem("proposed", "validated"), true);
    assert.equal(canTransitionAIWorkItem("validated", "running"), true);
    assert.equal(canTransitionAIWorkItem("running", "needs_user_approval"), true);
    assert.equal(canTransitionAIWorkItem("needs_user_approval", "completed"), true);
    assert.equal(canTransitionAIWorkItem("proposed", "completed"), false);
    assert.equal(canTransitionAIWorkItem("running", "completed"), false);
    assert.equal(canTransitionAIWorkItem("completed", "running"), false);
  });
  it("uses different instructions and prohibits invented research sources", () => {
    assert.match(aiWorkerInstruction("research"), /Never invent citations/);
    assert.match(aiWorkerInstruction("creation"), /private draft/);
    assert.match(aiWorkerInstruction("review"), /independent verification/);
  });
});
