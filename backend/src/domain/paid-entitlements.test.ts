import assert from "node:assert/strict";
import { describe, it } from "node:test";
import express from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import request from "supertest";
import { createRequirePaidEntitlement } from "../middleware/require-paid-entitlement.js";

const active = {
  status: "ACTIVE",
  verificationStatus: "VERIFIED",
  provider: "PAYSTACK",
  planId: "upshift-pro-monthly",
  providerReference: "provider_verified_reference",
  expiresAtMs: Date.now() + 60_000,
};

function appFor(record: unknown, roles: string[] = [], failLookup = false) {
  const app = express();
  app.use((req, _res, next) => {
    req.firebaseUser = { uid: "member-1", roles, admin: false } as unknown as DecodedIdToken;
    next();
  });
  app.get("/", createRequirePaidEntitlement(async () => {
    if (failLookup) throw new Error("Firestore unavailable");
    return record;
  }));
  app.get("/", (_req, res) => res.status(200).json({ ok: true }));
  return app;
}

describe("paid entitlement middleware", () => {
  it("allows only a currently active entitlement verified by a supported payment provider", async () => {
    const response = await request(appFor(active)).get("/");
    assert.equal(response.status, 200);
  });

  it("rejects missing, unverified, expired and malformed entitlements", async () => {
    for (const record of [
      null,
      { ...active, verificationStatus: "PENDING" },
      { ...active, expiresAtMs: Date.now() - 1 },
      { ...active, provider: "SANDBOX" },
      { ...active, providerReference: "" },
    ]) {
      const response = await request(appFor(record)).get("/");
      assert.equal(response.status, 403);
      assert.equal(response.body.error.code, "PAID_PLAN_REQUIRED");
    }
  });

  it("fails closed when the entitlement store is unavailable", async () => {
    const response = await request(appFor(null, [], true)).get("/");
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, "ENTITLEMENT_CHECK_UNAVAILABLE");
  });

  it("allows an administrator to access the editorial workspace without a member subscription", async () => {
    const response = await request(appFor(null, ["ADMIN"])).get("/");
    assert.equal(response.status, 200);
  });

  it("does not treat reviewer or moderator roles as paid membership", async () => {
    for (const role of ["REVIEWER", "MODERATOR"]) {
      const response = await request(appFor(null, [role])).get("/");
      assert.equal(response.status, 403);
      assert.equal(response.body.error.code, "PAID_PLAN_REQUIRED");
    }
  });
});
