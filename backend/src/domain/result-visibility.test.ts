import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canParticipantViewResult } from "./result-visibility.js";

describe("participant result visibility", () => {
  it("keeps results hidden while a competition is live or awaiting review", () => {
    assert.equal(canParticipantViewResult("LIVE", false), false);
    assert.equal(canParticipantViewResult("COMPLETED", false), false);
    assert.equal(canParticipantViewResult("COMPLETED", true), false);
  });

  it("requires official competition publication and a finalized personal result", () => {
    assert.equal(canParticipantViewResult("RESULTS_FINALIZED", false), false);
    assert.equal(canParticipantViewResult("RESULTS_FINALIZED", true), true);
  });
});
