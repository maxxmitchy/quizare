import { Router } from "express";
import { adminDb } from "../firebase.js";
import type { AdvancementProfile, AdvancementAction, EvidenceReference } from "../domain/advancement.js";
import { DEFAULT_PROFESSIONAL_PROFILE_SHARING } from "../domain/professional-profile-sharing.js";

export const publicProfilesRouter = Router();

const notFound = (res: import("express").Response) =>
  res.status(404).json({ error: { code: "PUBLIC_PROFILE_NOT_FOUND", message: "This professional profile is not available." } });

const publicEvidence = (items: unknown): Array<{ label: string; provenance: string; sourceSystem: string }> => {
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return [];
    const value = item as Partial<EvidenceReference>;
    if (value.provenance !== "system_recorded" && value.provenance !== "independently_verified") return [];
    return [{
      label: typeof value.label === "string" ? value.label : value.resourceType?.replaceAll("_", " ") ?? "Verified evidence",
      provenance: value.provenance,
      sourceSystem: typeof value.sourceSystem === "string" ? value.sourceSystem : "UPSHIFT",
    }];
  });
};

publicProfilesRouter.get("/:handle", async (req, res, next) => {
  try {
    const handle = String(req.params.handle ?? "").trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{2,40}$/.test(handle)) return notFound(res);

    const handleSnapshot = await adminDb.collection("user_handles").doc(handle).get();
    const uid = handleSnapshot.data()?.uid;
    if (!handleSnapshot.exists || typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return notFound(res);

    const [userSnapshot, profileSnapshot] = await Promise.all([
      adminDb.collection("users").doc(uid).get(),
      adminDb.collection("advancement_profiles").doc(uid).get(),
    ]);
    if (!userSnapshot.exists || userSnapshot.data()?.suspended === true || !profileSnapshot.exists) return notFound(res);

    const profile = profileSnapshot.data() as AdvancementProfile;
    const sharing = profile.sharing ?? DEFAULT_PROFESSIONAL_PROFILE_SHARING;
    if (sharing.visibility !== "public") return notFound(res);

    const user = userSnapshot.data() ?? {};
    const fields = sharing.fields;
    const result: Record<string, unknown> = {
      displayName: typeof user.displayName === "string" ? user.displayName : "UPSHIFT member",
      handle,
    };

    if (fields.professionalIdentity) {
      const identity = profile.professionalIdentity ?? {};
      result.professionalIdentity = {
        ...(identity.profession ? { profession: identity.profession } : {}),
        ...(identity.role ? { role: identity.role } : {}),
        ...(identity.industry ? { industry: identity.industry } : {}),
        ...(identity.experienceLevel ? { experienceLevel: identity.experienceLevel } : {}),
      };
    }
    if (fields.selfReportedSkills) result.selfReportedSkills = profile.selfReportedSkills ?? [];
    if (fields.interests) result.interests = profile.interests ?? [];
    if (fields.ambitions) result.ambitions = profile.ambitions ?? [];
    if (fields.verifiedCapabilities) result.verifiedCapabilities = publicEvidence(profile.verifiedCapabilities);

    if (fields.completedWork) {
      const actions = await adminDb.collection("advancement_actions")
        .where("uid", "==", uid)
        .where("status", "==", "completed")
        .limit(50)
        .get();
      result.completedWork = actions.docs.map((doc) => {
        const action = doc.data() as AdvancementAction;
        return {
          title: action.title,
          description: action.description,
          actionType: action.actionType,
          completedAtMs: action.completedAtMs,
          evidence: publicEvidence(action.completionEvidenceRefs),
        };
      });
    }

    if (fields.independentReviews) {
      const reviews = await adminDb.collection("upshift_peer_review_submissions")
        .where("ownerUid", "==", uid)
        .limit(25)
        .get();
      result.independentReviews = reviews.docs.map((doc) => {
        const review = doc.data();
        return {
          decision: review.decision,
          summary: review.summary,
          criteria: Array.isArray(review.criteria) ? review.criteria.map((item: Record<string, unknown>) => ({
            name: typeof item.name === "string" ? item.name : "Review criterion",
            result: item.result === "pass" || item.result === "needs_work" ? item.result : "not_applicable",
          })) : [],
          submittedAtMs: review.submittedAtMs,
          provenance: "independent_reviewer",
        };
      });
    }

    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).json({ profile: result });
  } catch (error) {
    return next(error);
  }
});
