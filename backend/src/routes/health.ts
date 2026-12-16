import { Router } from "express";

export type FirestoreReadinessProbe = () => Promise<void>;

export const createHealthRouter = (probe: FirestoreReadinessProbe) => {
  const router = Router();

  router.get("/live", (_req, res) => {
    // Liveness only checks that the process/event loop can serve HTTP.
    res.status(200).json({ status: "ok", service: "quizare-api" });
  });

  router.get("/ready", async (_req, res) => {
    try {
      await probe();
      res.status(200).json({ status: "ready", service: "quizare-api" });
    } catch {
      // Do not expose Firestore, IAM, or credential details in health responses.
      res.status(503).json({
        status: "not_ready",
        service: "quizare-api",
        error: { code: "DEPENDENCY_UNAVAILABLE", message: "A required service is unavailable." },
      });
    }
  });

  return router;
};
