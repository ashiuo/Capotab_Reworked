import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import {
  inviteStaffUser,
  listAuditLogs,
  listStaffUsers,
  listSystemSettings,
  recordAuthEvent,
  updateStaffUser,
  updateSystemSetting,
  type StaffRole,
} from "./src/db/users.ts";
import {
  extractClientIp,
  requireActiveStaff,
  requireAuth,
  requireRole,
  type AuthRequest,
} from "./src/middleware/auth.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getArg(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === name && args[i + 1]) {
      return args[i + 1];
    }
    if (args[i].startsWith(`${name}=`)) {
      return args[i].slice(name.length + 1);
    }
  }
  return undefined;
}

const PORT = Number(getArg("--port") ?? process.env.PORT) || 3000;
const HOST = getArg("--host") ?? "0.0.0.0";
const isProduction = process.env.NODE_ENV === "production";

const VALID_ROLES = new Set<StaffRole>(["admin", "supervisor", "cashier", "agent"]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,50}$/;
const DECIMAL_REGEX = /^\d+(\.\d{1,6})?$/;

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/auth/me", requireAuth, (req: AuthRequest, res) => {
  const user = req.staffUser!;
  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      username: user.username,
      role: user.role,
      phone: user.phone,
      isActive: user.isActive,
      memberId: user.memberId,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    },
  });
});

app.post("/api/auth/logout-event", requireAuth, async (req: AuthRequest, res) => {
  try {
    await recordAuthEvent({
      actorUserId: req.staffUser!.id,
      actorEmail: req.staffUser!.email,
      action: "AUTH_LOGOUT",
      ipAddress: extractClientIp(req),
    });
    res.json({ ok: true });
  } catch (error) {
    console.error("Failed to record logout event:", error);
    res.status(500).json({ error: "Erreur lors de la déconnexion." });
  }
});

app.get(
  "/api/users",
  requireAuth,
  requireActiveStaff,
  requireRole("admin", "supervisor"),
  async (_req: AuthRequest, res) => {
    try {
      const staff = await listStaffUsers();
      res.json({
        users: staff.map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          username: u.username,
          role: u.role,
          phone: u.phone,
          isActive: u.isActive,
          memberId: u.memberId,
          linkedAccount: !u.uid.startsWith("pending:"),
          createdAt: u.createdAt,
          lastLoginAt: u.lastLoginAt,
        })),
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Erreur serveur";
      res.status(500).json({ error: msg });
    }
  },
);

app.post(
  "/api/users",
  requireAuth,
  requireActiveStaff,
  requireRole("admin"),
  async (req: AuthRequest, res) => {
    const body = req.body as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const role = typeof body.role === "string" ? (body.role as StaffRole) : "cashier";
    const phone = typeof body.phone === "string" ? body.phone.trim() : undefined;
    const isActive = typeof body.isActive === "boolean" ? body.isActive : true;

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({ error: "Adresse e-mail invalide." });
    }
    if (fullName.length < 2 || fullName.length > 150) {
      return res
        .status(400)
        .json({ error: "Le nom complet doit contenir entre 2 et 150 caractères." });
    }
    if (!USERNAME_REGEX.test(username)) {
      return res.status(400).json({
        error:
          "Le nom d'utilisateur doit contenir 3 à 50 caractères alphanumériques (._-).",
      });
    }
    if (!VALID_ROLES.has(role)) {
      return res.status(400).json({ error: "Rôle utilisateur invalide." });
    }

    try {
      const created = await inviteStaffUser({
        email,
        fullName,
        username,
        role,
        phone,
        isActive,
        actor: req.staffUser!,
        ipAddress: extractClientIp(req),
      });
      return res.status(201).json({ user: created });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Création impossible.";
      const status = msg.includes("existe déjà") ? 409 : 500;
      return res.status(status).json({ error: msg });
    }
  },
);

app.patch(
  "/api/users/:id",
  requireAuth,
  requireActiveStaff,
  requireRole("admin"),
  async (req: AuthRequest, res) => {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ error: "Identifiant utilisateur invalide." });
    }

    const body = req.body as Record<string, unknown>;
    const role =
      body.role !== undefined ? (String(body.role) as StaffRole) : undefined;
    const isActive =
      body.isActive !== undefined ? Boolean(body.isActive) : undefined;
    const phone =
      body.phone !== undefined
        ? body.phone === null
          ? null
          : String(body.phone).trim().slice(0, 30)
        : undefined;

    if (role !== undefined && !VALID_ROLES.has(role)) {
      return res.status(400).json({ error: "Rôle utilisateur invalide." });
    }

    try {
      const updated = await updateStaffUser({
        targetUserId,
        role,
        isActive,
        phone,
        actor: req.staffUser!,
        ipAddress: extractClientIp(req),
      });
      return res.json({ user: updated });
    } catch (error: unknown) {
      const code = error instanceof Error ? error.message : "";
      if (code === "NOT_FOUND") {
        return res.status(404).json({ error: "Utilisateur introuvable." });
      }
      if (code === "SELF_LOCKOUT") {
        return res.status(400).json({
          error:
            "Impossible de désactiver ou rétrograder votre propre compte administrateur.",
        });
      }
      if (code === "LAST_ADMIN") {
        return res.status(400).json({
          error: "Au moins un administrateur actif doit être conservé.",
        });
      }
      return res
        .status(500)
        .json({ error: "Impossible de mettre à jour cet utilisateur." });
    }
  },
);

app.get(
  "/api/settings",
  requireAuth,
  requireActiveStaff,
  async (_req: AuthRequest, res) => {
    try {
      const settings = await listSystemSettings();
      res.json({ settings });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Erreur serveur";
      res.status(500).json({ error: msg });
    }
  },
);

app.patch(
  "/api/settings/:key",
  requireAuth,
  requireActiveStaff,
  requireRole("admin"),
  async (req: AuthRequest, res) => {
    const key = String(req.params.key || "").trim();
    const body = req.body as Record<string, unknown>;
    const value = typeof body.value === "string" ? body.value.trim() : "";

    if (!key || !DECIMAL_REGEX.test(value)) {
      return res.status(400).json({
        error: "Valeur numérique valide requise (ex. 25000.00 ou 0.003).",
      });
    }

    try {
      const updated = await updateSystemSetting({
        key,
        value,
        actor: req.staffUser!,
        ipAddress: extractClientIp(req),
      });
      return res.json({ setting: updated });
    } catch (error: unknown) {
      if (error instanceof Error && error.message === "NOT_FOUND") {
        return res.status(404).json({ error: "Paramètre introuvable." });
      }
      return res
        .status(500)
        .json({ error: "Impossible de mettre à jour ce paramètre." });
    }
  },
);

app.get(
  "/api/audit-logs",
  requireAuth,
  requireActiveStaff,
  requireRole("admin", "supervisor"),
  async (req: AuthRequest, res) => {
    const rawLimit = Number(req.query.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
    try {
      const logs = await listAuditLogs(limit);
      res.json({ logs });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : "Erreur serveur";
      res.status(500).json({ error: msg });
    }
  },
);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Point d'accès API introuvable." });
});

let viteServerPromise: Promise<import("vite").ViteDevServer> | undefined;

if (isProduction) {
  const distDir = path.resolve(__dirname, "frontend/dist");
  app.use(express.static(distDir));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
} else {
  viteServerPromise = import("vite").then(({ createServer }) =>
    createServer({
      configFile: path.resolve(__dirname, "frontend/vite.config.js"),
      root: path.resolve(__dirname, "frontend"),
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
    }),
  );

  app.use(async (req, res, next) => {
    try {
      const vite = await viteServerPromise!;
      vite.middlewares(req, res, next);
    } catch (err) {
      next(err);
    }
  });
}

const server = app.listen(PORT, HOST, () => {
  console.log(`KAPOTAB server listening on http://${HOST}:${PORT}`);
});

async function shutdown() {
  if (viteServerPromise) {
    try {
      const vite = await viteServerPromise;
      await vite.close();
    } catch {
      // ignore cleanup errors on shutdown
    }
  }
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
