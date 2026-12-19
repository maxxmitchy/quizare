import type { RequestHandler } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import { adminAuth, adminDb } from "../firebase.js";

declare global {
  namespace Express {
    interface Request {
      firebaseUser?: DecodedIdToken;
    }
  }
}

export type TokenVerifier = (token: string) => Promise<DecodedIdToken>;

const defaultVerifier: TokenVerifier = (token) => adminAuth.verifyIdToken(token, true);

export const createRequireAuth = (verifyToken: TokenVerifier = defaultVerifier, enforceActiveAccount = true): RequestHandler =>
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
    } catch {
      res.status(401).json({ error: { code: "INVALID_TOKEN", message: "The supplied identity token is invalid or expired." } });
      return;
    }

    if (enforceActiveAccount) {
      try {
        const profile = await adminDb.collection("users").doc(req.firebaseUser.uid).get();
        if (profile.data()?.suspended === true) {
          res.status(403).json({ error: { code: "ACCOUNT_SUSPENDED", message: "This account is suspended. Contact QUIZARE support for assistance." } });
          return;
        }
      } catch (error) {
        // A temporary Firestore failure is an availability error, not proof
        // that the caller's Firebase identity token is invalid.
        next(error);
        return;
      }
    }

    next();
  };

export const requireAuth: RequestHandler = createRequireAuth();
export const createOptionalAuth = (verifyToken: TokenVerifier = defaultVerifier, enforceActiveAccount = true): RequestHandler =>
  async (req, res, next) => {
    const authorization = req.header("authorization");
    if (!authorization) {
      next();
      return;
    }
    if (!authorization.startsWith("Bearer ")) {
      res.status(401).json({ error: { code: "INVALID_AUTHORIZATION", message: "Use a Firebase Bearer token when providing authorization." } });
      return;
    }
    const token = authorization.slice("Bearer ".length).trim();
    if (!token) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "The supplied identity token is empty." } });
      return;
    }
    try {
      req.firebaseUser = await verifyToken(token);
    } catch {
      res.status(401).json({ error: { code: "INVALID_TOKEN", message: "The supplied identity token is invalid or expired." } });
      return;
    }
    if (enforceActiveAccount) {
      try {
        const profile = await adminDb.collection("users").doc(req.firebaseUser.uid).get();
        if (profile.data()?.suspended === true) {
          res.status(403).json({ error: { code: "ACCOUNT_SUSPENDED", message: "This account is suspended. Contact QUIZARE support for assistance." } });
          return;
        }
      } catch (error) {
        next(error);
        return;
      }
    }
    next();
  };

export const optionalAuth: RequestHandler = createOptionalAuth();
