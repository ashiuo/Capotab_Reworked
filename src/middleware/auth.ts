import type { NextFunction, Request, Response } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import type { UserRecord } from "../db/schema.ts";
import { syncAuthenticatedUser, type StaffRole } from "../db/users.ts";
import { adminAuth } from "../lib/firebase-admin.ts";

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  staffUser?: UserRecord;
}

export function extractClientIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim().slice(0, 64);
  }
  return req.ip?.slice(0, 64) ?? null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Authentification requise : jeton manquant." });
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return res
      .status(401)
      .json({ error: "Authentification requise : jeton vide." });
  }

  let decodedToken: DecodedIdToken;
  try {
    decodedToken = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    return res.status(401).json({ error: "Session invalide ou expirée." });
  }

  if (!decodedToken.email) {
    return res
      .status(403)
      .json({ error: "Le compte Google doit fournir une adresse e-mail." });
  }

  try {
    const staffUser = await syncAuthenticatedUser({
      uid: decodedToken.uid,
      email: decodedToken.email,
      displayName:
        typeof decodedToken.name === "string" ? decodedToken.name : null,
      ipAddress: extractClientIp(req),
    });

    req.firebaseUser = decodedToken;
    req.staffUser = staffUser;
    return next();
  } catch (error) {
    console.error("Failed to load user record:", error);
    return res
      .status(500)
      .json({ error: "Impossible de vérifier votre compte utilisateur." });
  }
};

export const requireActiveStaff = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  if (!req.staffUser || !req.staffUser.isActive) {
    return res.status(403).json({
      error:
        "Accès refusé : votre compte est en attente d'activation par un administrateur.",
    });
  }
  return next();
};

export const requireRole = (...allowedRoles: StaffRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.staffUser || !allowedRoles.includes(req.staffUser.role)) {
      return res.status(403).json({
        error: "Accès refusé : autorisations insuffisantes pour cette action.",
      });
    }
    return next();
  };
};
