import type { RequestHandler } from "express";
import { adminDb } from "../firebase.js";

export interface VerifiedPaidEntitlement {
  status: "ACTIVE";
  verificationStatus: "VERIFIED";
  provider: "PAYSTACK" | "FLUTTERWAVE";
  planId: string;
  providerReference: string;
  expiresAtMs: number;
}

export function isVerifiedPaidEntitlement(
  value: unknown,
  nowMs = Date.now(),
): value is VerifiedPaidEntitlement {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return record.status === "ACTIVE"
    && record.verificationStatus === "VERIFIED"
    && (record.provider === "PAYSTACK" || record.provider === "FLUTTERWAVE")
    && typeof record.planId === "string" && record.planId.trim().length > 0
    && typeof record.providerReference === "string" && record.providerReference.trim().length > 0
    && Number.isSafeInteger(record.expiresAtMs)
    && Number(record.expiresAtMs) > nowMs;
}

export interface PaidEntitlementSummary {
  paidAccess: boolean;
  planId: string | null;
  expiresAtMs: number | null;
}

export async function getPaidEntitlementSummary(uid: string, nowMs = Date.now()): Promise<PaidEntitlementSummary> {
  const snapshot = await adminDb.collection("billing_entitlements").doc(uid).get();
  const record = snapshot.exists ? snapshot.data() : null;
  if (!isVerifiedPaidEntitlement(record, nowMs)) {
    return { paidAccess: false, planId: null, expiresAtMs: null };
  }
  return {
    paidAccess: true,
    planId: record.planId,
    expiresAtMs: Number(record.expiresAtMs),
  };
}

type EntitlementLookup = (uid: string) => Promise<unknown>;
export type PaidEntitlementOptions = { allowEditorialStaff?: boolean };

export function createRequirePaidEntitlement(
  lookup: EntitlementLookup = async (uid) => {
    const snapshot = await adminDb.collection("billing_entitlements").doc(uid).get();
    return snapshot.exists ? snapshot.data() : null;
  },
  options: PaidEntitlementOptions = {},
): RequestHandler {
  return async (req, res, next) => {
    const user = req.firebaseUser;
    if (!user?.uid) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
      return;
    }
    const roles = Array.isArray(user.roles) ? user.roles.filter((role): role is string => typeof role === "string") : [];
    if (user.admin === true || roles.includes("ADMIN") || (options.allowEditorialStaff && (roles.includes("REVIEWER") || roles.includes("MODERATOR")))) {
      next();
      return;
    }
    try {
      const record = await lookup(user.uid);
      if (!isVerifiedPaidEntitlement(record)) {
        res.status(403).json({
          error: {
            code: "PAID_PLAN_REQUIRED",
            message: "An active, verified paid membership is required to access this workspace.",
          },
        });
        return;
      }
      next();
    } catch {
      res.status(503).json({
        error: {
          code: "ENTITLEMENT_CHECK_UNAVAILABLE",
          message: "Paid membership could not be verified right now. Please try again.",
        },
      });
    }
  };
}

export const requirePaidEntitlement = (options?: PaidEntitlementOptions): RequestHandler =>
  createRequirePaidEntitlement(undefined, options);
