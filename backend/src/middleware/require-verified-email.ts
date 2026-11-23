import type { RequestHandler } from "express";

export const requireVerifiedEmail: RequestHandler = (req, res, next) => {
  if (!req.firebaseUser) {
    res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
    return;
  }
  if (req.firebaseUser.email_verified !== true) {
    res.status(403).json({ error: { code: "EMAIL_VERIFICATION_REQUIRED", message: "Verify your email before accessing production competition workflows." } });
    return;
  }
  next();
};
