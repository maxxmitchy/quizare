import type { RequestHandler } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth } from "../firebase.js";

export type TokenVerifier = (token: string) => Promise<DecodedIdToken>;

const defaultVerifier: TokenVerifier = (token) => adminAuth.verifyIdToken(token, true);

export const createRequireAuth = (verifyToken: TokenVerifier = defaultVerifier): RequestHandler =>
  async (req, res, next) => {
    const authorization = req.header("authorization");
    if (!authorization?.startsWith("Bearer ")) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "A Firebase ID token is required." } });
      return;
    }

    const token = authorization.slice("Bearer ".length).trim();
    if (!token) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "A Firebase ID token is required." } });
      return;
    }

    try {
      req.firebaseUser = await verifyToken(token);
      next();
    } catch {
      res.status(401).json({ error: { code: "INVALID_TOKEN", message: "The supplied identity token is invalid or expired." } });
    }
  };

export const requireAuth = createRequireAuth();