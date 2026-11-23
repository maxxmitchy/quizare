import { Router } from "express";

export const healthRouter = Router();

healthRouter.get("/live", (_req, res) => {
  res.status(200).json({ status: "ok", service: "quizare-api" });
});

healthRouter.get("/ready", (_req, res) => {
  // Readiness confirms the process has completed configuration and route startup.
  // Dependency-specific probes will be added with the Firestore repository slice.
  res.status(200).json({ status: "ready", service: "quizare-api" });
});