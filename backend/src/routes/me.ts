import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";

export const meRouter = Router();

meRouter.get("/", requireAuth, (req, res) => {
  const user = req.firebaseUser;
  if (!user) {
    res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication is required." } });
    return;
  }

  const roleClaims = Array.isArray(user.roles)
    ? user.roles.filter((role): role is string => typeof role === "string")
    : [];
  const isAdmin = user.admin === true;
  const roles = [...new Set([...roleClaims, ...(isAdmin ? ["ADMIN"] : [])])];

  res.status(200).json({
    uid: user.uid,
    email: typeof user.email === "string" ? user.email : null,
    emailVerified: user.email_verified === true,
    admin: isAdmin,
    roles,
  });
});