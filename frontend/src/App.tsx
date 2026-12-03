import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createStaffInvite,
  fetchAuditLogs,
  fetchCurrentUser,
  fetchStaffUsers,
  fetchSystemSettings,
  recordLogoutEvent,
  updateStaffMember,
  updateSystemSettingValue,
  type AuditLogEntry,
  type StaffRole,
  type StaffUser,
  type SystemSetting,
} from "./lib/api.ts";
import {
  clearCachedToken,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuthState,
} from "./lib/firebase.ts";

type ActiveTab = "dashboard" | "staff" | "audit" | "settings";

const ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Administrateur",
  supervisor: "Superviseur",
  cashier: "Caissier",
  agent: "Agent de suivi",
};

const ACTION_LABELS: Record<string, string> = {
  AUTH_LOGIN: "Connexion réussie",
  AUTH_LOGOUT: "Déconnexion",
  AUTH_BOOTSTRAP_ADMIN_CREATED: "Création administrateur initial",
  AUTH_PENDING_USER_REGISTERED: "Inscription en attente",
  AUTH_INVITED_USER_ACTIVATED_LOGIN: "Activation du compte invité",
  STAFF_USER_CREATED: "Ajout membre du personnel",
  STAFF_USER_UPDATED: "Modification rôle / statut",
  SYSTEM_SETTING_UPDATED: "Modification paramètre",
};

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "Jamais";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-HT", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatDetails(details: Record<string, unknown> | null): string {
  if (!details || Object.keys(details).length === 0) return "—";
  return Object.entries(details)
    .map(([key, val]) => `${key}: ${typeof val === "object" ? JSON.stringify(val) : String(val)}`)
    .join(" · ");
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [staffUser, setStaffUser] = useState<StaffUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isRefreshingProfile, setIsRefreshingProfile] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>("dashboard");
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffSearch, setStaffSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | StaffRole>("all");

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFullName, setInviteFullName] = useState("");
  const [inviteUsername, setInviteUsername] = useState("");
  const [inviteRole, setInviteRole] = useState<StaffRole>("cashier");
  const [invitePhone, setInvitePhone] = useState("");
  const [inviteActive, setInviteActive] = useState(true);
  const [inviteSaving, setInviteSaving] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditQuery, setAuditQuery] = useState("");

  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [settingSaving, setSettingSaving] = useState(false);

  const loadSessionProfile = useCallback(async () => {
    try {
      const { user } = await fetchCurrentUser();
      setStaffUser(user);
      setAuthError(null);
    } catch (err) {
      setStaffUser(null);
      setAuthError(err instanceof Error ? err.message : "Impossible de vérifier la session.");
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeAuthState(async (firebaseUser, token) => {
      if (!firebaseUser || !token) {
        setStaffUser(null);
        setAuthReady(true);
        return;
      }
      await loadSessionProfile();
    });
    return unsubscribe;
  }, [loadSessionProfile]);

  const loadWorkspaceData = useCallback(
    async (user: StaffUser) => {
      if (!user.isActive) return;

      setSettingsLoading(true);
      try {
        const res = await fetchSystemSettings();
        setSettings(res.settings);
      } catch (err) {
        setNotice({
          kind: "error",
          text: err instanceof Error ? err.message : "Erreur de chargement des paramètres.",
        });
      } finally {
        setSettingsLoading(false);
      }

      if (user.role === "admin" || user.role === "supervisor") {
        setStaffLoading(true);
        setAuditLoading(true);
        try {
          const [usersRes, auditRes] = await Promise.all([
            fetchStaffUsers(),
            fetchAuditLogs(60),
          ]);
          setStaffList(usersRes.users);
          setAuditLogs(auditRes.logs);
        } catch (err) {
          setNotice({
            kind: "error",
            text: err instanceof Error ? err.message : "Erreur de chargement des données.",
          });
        } finally {
          setStaffLoading(false);
          setAuditLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (staffUser?.isActive) {
      void loadWorkspaceData(staffUser);
    }
  }, [staffUser, loadWorkspaceData]);

  const handleGoogleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      await loadSessionProfile();
    } catch (err) {
      clearCachedToken();
      const message =
        err instanceof Error && err.message.includes("popup-closed-by-user")
          ? "Fenêtre de connexion fermée avant la validation."
          : err instanceof Error
            ? err.message
            : "Échec de la connexion Google.";
      setAuthError(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await recordLogoutEvent();
    } catch {
      // proceed with client sign-out even if audit logging fails
    }
    await signOutGoogle();
    setStaffUser(null);
    setStaffList([]);
    setAuditLogs([]);
    setSettings([]);
    setActiveTab("dashboard");
    setNotice(null);
    setAuthError(null);
  };

  const handleRefreshAccess = async () => {
    setIsRefreshingProfile(true);
    await loadSessionProfile();
    setIsRefreshingProfile(false);
  };

  const handleInviteSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setInviteSaving(true);
    setNotice(null);
    try {
      const { user } = await createStaffInvite({
        email: inviteEmail,
        fullName: inviteFullName,
        username: inviteUsername,
        role: inviteRole,
        phone: invitePhone,
        isActive: inviteActive,
      });
      setStaffList((prev) => [...prev, user]);
      setInviteEmail("");
      setInviteFullName("");
      setInviteUsername("");
      setInvitePhone("");
      setInviteRole("cashier");
      setInviteActive(true);
      setNotice({
        kind: "ok",
        text: `Compte autorisé pour ${user.fullName} (${ROLE_LABELS[user.role]}).`,
      });
      const auditRes = await fetchAuditLogs(60);
      setAuditLogs(auditRes.logs);
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Création impossible.",
      });
    } finally {
      setInviteSaving(false);
    }
  };

  const handleStaffPatch = async (
    target: StaffUser,
    patch: { role?: StaffRole; isActive?: boolean },
  ) => {
    setNotice(null);
    try {
      const { user: updated } = await updateStaffMember(target.id, patch);
      setStaffList((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setNotice({
        kind: "ok",
        text: `Accès mis à jour pour ${updated.fullName}.`,
      });
      const auditRes = await fetchAuditLogs(60);
      setAuditLogs(auditRes.logs);
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Mise à jour impossible.",
      });
    }
  };

  const handleSaveSetting = async (key: string) => {
    setSettingSaving(true);
    setNotice(null);
    try {
      const { setting } = await updateSystemSettingValue(key, editingValue);
      setSettings((prev) => prev.map((item) => (item.key === key ? setting : item)));
      setEditingKey(null);
      setEditingValue("");
      setNotice({
        kind: "ok",
        text: `Paramètre ${key} enregistré et journalisé.`,
      });
      if (staffUser?.role === "admin" || staffUser?.role === "supervisor") {
        const auditRes = await fetchAuditLogs(60);
        setAuditLogs(auditRes.logs);
      }
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Mise à jour du paramètre impossible.",
      });
    } finally {
      setSettingSaving(false);
    }
  };

  const filteredStaff = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffList.filter((member) => {
      if (roleFilter !== "all" && member.role !== roleFilter) return false;
      if (!q) return true;
      return (
        member.fullName.toLowerCase().includes(q) ||
        member.email.toLowerCase().includes(q) ||
        member.username.toLowerCase().includes(q)
      );
    });
  }, [staffList, staffSearch, roleFilter]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (entry) =>
        entry.action.toLowerCase().includes(q) ||
        (entry.actorEmail ?? "").toLowerCase().includes(q) ||
        (entry.targetTable ?? "").toLowerCase().includes(q),
    );
  }, [auditLogs, auditQuery]);

  const canManageUsers = staffUser?.role === "admin";
  const canViewAuditAndStaff =
    staffUser?.role === "admin" || staffUser?.role === "supervisor";

  if (!authReady) {
    return (
      <main className="auth-shell">
        <div className="auth-container">
          <div className="auth-brand">KAPOTAB</div>
          <p className="muted-copy">Vérification de la session en cours…</p>
        </div>
      </main>
    );
  }

  if (!staffUser) {
    return (
      <main className="auth-shell">
        <header className="topbar">
          <a className="wordmark" href="/" aria-label="KAPOTAB, accueil">
            KAPOTAB
          </a>
          <span className="topbar-note">Gestion coopérative · Accès sécurisé</span>
        </header>

        <section className="auth-grid" aria-labelledby="login-title">
          <div className="auth-hero">
            <p className="kicker">Système de gestion coopérative</p>
            <h1 id="login-title" className="hero-title">
              KAPOTAB
            </h1>
            <p className="hero-description">
              Espace réservé au personnel autorisé de la coopérative. Chaque connexion,
              modification de rôle et règle financière est contrôlée côté serveur et
              enregistrée dans le journal d&apos;audit.
            </p>
          </div>

          <div className="login-panel">
            <h2 className="panel-title">Connexion du personnel</h2>
            <p className="panel-subtitle">
              Utilisez votre compte Google professionnel pour ouvrir une session vérifiée.
            </p>

            {authError && (
              <div className="alert-banner alert-error" role="alert">
                {authError}
              </div>
            )}

            <button
              type="button"
              className="google-btn"
              onClick={handleGoogleSignIn}
              disabled={isSigningIn}
            >
              <GoogleMark />
              <span>
                {isSigningIn ? "Connexion en cours…" : "Se connecter avec Google"}
              </span>
            </button>

            <div className="divider-rule" />

            <dl className="role-overview">
              <div>
                <dt>Administrateur</dt>
                <dd>Gestion des accès, rôles et paramètres de la coopérative</dd>
              </div>
              <div>
                <dt>Superviseur</dt>
                <dd>Audit des opérations, validations et supervision des comptes</dd>
              </div>
              <div>
                <dt>Caissier &amp; Agent</dt>
                <dd>Opérations courantes de guichet et suivi des échéances</dd>
              </div>
            </dl>
          </div>
        </section>

        <footer className="quiet-footer">
          <span>KAPOTAB Coopérative</span>
          <span aria-hidden="true">·</span>
          <span>Portail interne du personnel</span>
        </footer>
      </main>
    );
  }

  if (!staffUser.isActive) {
    return (
      <main className="app-shell">
        <header className="app-topbar">
          <a className="wordmark" href="/">
            KAPOTAB
          </a>
          <nav className="app-nav" aria-label="Navigation">
            <span className="nav-muted">Validation requise</span>
          </nav>
          <div className="topbar-actions">
            <button type="button" className="btn-secondary" onClick={handleSignOut}>
              Déconnexion
            </button>
          </div>
        </header>

        <section className="pending-container">
          <div className="surface-panel">
            <p className="kicker">Accès en attente</p>
            <h1 className="section-heading">Compte enregistré, activation requise</h1>
            <p className="body-copy">
              Votre identité Google a été vérifiée, mais votre accès aux modules
              coopératifs doit être activé par un administrateur KAPOTAB.
            </p>

            <div className="meta-line">
              <span>{staffUser.fullName}</span>
              <span aria-hidden="true">·</span>
              <span>{staffUser.email}</span>
              <span aria-hidden="true">·</span>
              <span>Rôle attribué : {ROLE_LABELS[staffUser.role]}</span>
            </div>

            <div className="button-row">
              <button
                type="button"
                className="btn-primary"
                onClick={handleRefreshAccess}
                disabled={isRefreshingProfile}
              >
                {isRefreshingProfile ? "Vérification…" : "Actualiser l'accès"}
              </button>
              <button type="button" className="btn-secondary" onClick={handleSignOut}>
                Changer de compte
              </button>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-topbar">
        <a className="wordmark" href="/">
          KAPOTAB
        </a>

        <nav className="app-nav" aria-label="Navigation principale">
          <button
            type="button"
            className={`nav-link ${activeTab === "dashboard" ? "is-active" : ""}`}
            onClick={() => setActiveTab("dashboard")}
          >
            Tableau de bord
          </button>
          {canViewAuditAndStaff && (
            <button
              type="button"
              className={`nav-link ${activeTab === "staff" ? "is-active" : ""}`}
              onClick={() => setActiveTab("staff")}
            >
              Personnel &amp; Rôles
            </button>
          )}
          {canViewAuditAndStaff && (
            <button
              type="button"
              className={`nav-link ${activeTab === "audit" ? "is-active" : ""}`}
              onClick={() => setActiveTab("audit")}
            >
              Journal d&apos;audit
            </button>
          )}
          <button
            type="button"
            className={`nav-link ${activeTab === "settings" ? "is-active" : ""}`}
            onClick={() => setActiveTab("settings")}
          >
            Paramètres
          </button>
        </nav>

        <div className="topbar-actions">
          <button type="button" className="btn-secondary" onClick={handleSignOut}>
            Déconnexion
          </button>
        </div>
      </header>

      <main className="workspace-main">
        {notice && (
          <div
            className={`alert-banner ${
              notice.kind === "error" ? "alert-error" : "alert-ok"
            }`}
            role="status"
          >
            <span>{notice.text}</span>
            <button
              type="button"
              className="alert-dismiss"
              onClick={() => setNotice(null)}
            >
              Fermer
            </button>
          </div>
        )}

        {activeTab === "dashboard" && (
          <section aria-labelledby="dash-title">
            <div className="page-header">
              <div>
                <p className="kicker">Poste de travail coopératif</p>
                <h1 id="dash-title" className="section-heading">
                  Bonjour, {staffUser.fullName}
                </h1>
                <div className="meta-line">
                  <span>{ROLE_LABELS[staffUser.role]}</span>
                  <span aria-hidden="true">·</span>
                  <span className="mono-text">@{staffUser.username}</span>
                  <span aria-hidden="true">·</span>
                  <span>{staffUser.email}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular">
                    Dernière connexion : {formatDateTime(staffUser.lastLoginAt)}
                  </span>
                </div>
              </div>
            </div>

            <div className="two-column-grid">
              <div className="surface-panel">
                <h2 className="panel-title">Socle actif — Jalon 2</h2>
                <p className="body-copy">
                  Les contrôles d&apos;accès, l&apos;authentification vérifiée et la
                  journalisation immuable sont opérationnels.
                </p>
                <ul className="plain-list">
                  <li>
                    <strong>Session &amp; rôles :</strong> autorisations vérifiées sur
                    chaque requête serveur ({ROLE_LABELS[staffUser.role]}).
                  </li>
                  <li>
                    <strong>Séparation des tâches :</strong> aucun employé ne peut
                    traiter sa propre opération financière.
                  </li>
                  <li>
                    <strong>Traçabilité :</strong> chaque connexion, changement de rôle
                    et réglage est conservé dans le journal d&apos;audit.
                  </li>
                </ul>
              </div>

              <div className="surface-panel">
                <h2 className="panel-title">Prochaines étapes du plan</h2>
                <p className="body-copy">
                  Les modules financiers seront activés étape par étape après validation
                  de chaque jalon.
                </p>
                <ul className="plain-list">
                  <li>
                    <strong>Jalon 3 :</strong> Fiches membres, documents d&apos;identité,
                    comptes épargne et co-titulaires.
                  </li>
                  <li>
                    <strong>Jalon 4 :</strong> Dépôts, retraits, chèques en attente et
                    grand livre transactionnel.
                  </li>
                  <li>
                    <strong>Jalon 5–6 :</strong> Prêts 12 mois, pénalités, caisse coffre
                    et intérêts d&apos;épargne.
                  </li>
                </ul>
              </div>
            </div>

            <div className="surface-panel section-spacer">
              <div className="panel-header-row">
                <h2 className="panel-title">Règles coopératives confirmées</h2>
                <button
                  type="button"
                  className="text-action"
                  onClick={() => setActiveTab("settings")}
                >
                  Voir tous les paramètres
                </button>
              </div>
              {settingsLoading ? (
                <p className="muted-copy">Chargement des paramètres…</p>
              ) : (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Règle</th>
                        <th>Description</th>
                        <th className="align-right">Valeur</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settings.map((item) => (
                        <tr key={item.key}>
                          <td className="mono-text">{item.key}</td>
                          <td>{item.description}</td>
                          <td className="align-right mono-text tabular">{item.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "staff" && canViewAuditAndStaff && (
          <section aria-labelledby="staff-title">
            <div className="page-header">
              <div>
                <p className="kicker">Administration des accès</p>
                <h1 id="staff-title" className="section-heading">
                  Personnel &amp; Rôles
                </h1>
                <div className="meta-line">
                  <span className="tabular">{staffList.length} comptes enregistrés</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular">
                    {staffList.filter((u) => u.isActive).length} actifs
                  </span>
                </div>
              </div>
            </div>

            {canManageUsers && (
              <form className="surface-panel section-spacer" onSubmit={handleInviteSubmit}>
                <h2 className="panel-title">Autoriser un nouveau membre du personnel</h2>
                <p className="panel-subtitle">
                  Pré-enregistrez l&apos;adresse Google d&apos;un employé et attribuez son
                  rôle avant sa première connexion.
                </p>

                <div className="form-grid">
                  <label className="field">
                    <span>Nom complet</span>
                    <input
                      type="text"
                      required
                      value={inviteFullName}
                      onChange={(e) => setInviteFullName(e.target.value)}
                      placeholder="Ex. Marie Claire Jean"
                    />
                  </label>
                  <label className="field">
                    <span>E-mail Google</span>
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="employe@exemple.org"
                    />
                  </label>
                  <label className="field">
                    <span>Identifiant</span>
                    <input
                      type="text"
                      required
                      value={inviteUsername}
                      onChange={(e) => setInviteUsername(e.target.value)}
                      placeholder="marie.jean"
                    />
                  </label>
                  <label className="field">
                    <span>Rôle</span>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as StaffRole)}
                    >
                      <option value="cashier">Caissier</option>
                      <option value="supervisor">Superviseur</option>
                      <option value="agent">Agent de suivi</option>
                      <option value="admin">Administrateur</option>
                    </select>
                  </label>
                  <label className="field">
                    <span>Téléphone (optionnel)</span>
                    <input
                      type="text"
                      value={invitePhone}
                      onChange={(e) => setInvitePhone(e.target.value)}
                      placeholder="+509 0000-0000"
                    />
                  </label>
                  <label className="checkbox-field">
                    <input
                      type="checkbox"
                      checked={inviteActive}
                      onChange={(e) => setInviteActive(e.target.checked)}
                    />
                    <span>Activer l&apos;accès immédiatement</span>
                  </label>
                </div>

                <div className="button-row">
                  <button type="submit" className="btn-primary" disabled={inviteSaving}>
                    {inviteSaving ? "Enregistrement…" : "Ajouter au personnel"}
                  </button>
                </div>
              </form>
            )}

            <div className="surface-panel">
              <div className="toolbar-row">
                <input
                  type="search"
                  className="search-input"
                  placeholder="Rechercher par nom, identifiant ou e-mail…"
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                />

                <div className="segmented-bar" role="group" aria-label="Filtrer par rôle">
                  {(["all", "admin", "supervisor", "cashier", "agent"] as const).map(
                    (roleKey) => (
                      <button
                        key={roleKey}
                        type="button"
                        className={`seg-btn ${roleFilter === roleKey ? "is-active" : ""}`}
                        onClick={() => setRoleFilter(roleKey)}
                      >
                        {roleKey === "all" ? "Tous" : ROLE_LABELS[roleKey]}
                      </button>
                    ),
                  )}
                </div>
              </div>

              {staffLoading ? (
                <p className="muted-copy">Chargement du personnel…</p>
              ) : filteredStaff.length === 0 ? (
                <p className="muted-copy">Aucun utilisateur ne correspond au filtre.</p>
              ) : (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Nom complet</th>
                        <th>Identifiant</th>
                        <th>E-mail</th>
                        <th>Rôle</th>
                        <th>Statut</th>
                        <th>Dernière connexion</th>
                        {canManageUsers && <th className="align-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStaff.map((member) => {
                        const isSelf = member.id === staffUser.id;
                        return (
                          <tr key={member.id}>
                            <td className="mono-text tabular">#{member.id}</td>
                            <td>{member.fullName}</td>
                            <td className="mono-text">@{member.username}</td>
                            <td>{member.email}</td>
                            <td>
                              {canManageUsers && !isSelf ? (
                                <select
                                  aria-label={`Rôle de ${member.fullName}`}
                                  className="inline-select"
                                  value={member.role}
                                  onChange={(e) =>
                                    void handleStaffPatch(member, {
                                      role: e.target.value as StaffRole,
                                    })
                                  }
                                >
                                  <option value="admin">Administrateur</option>
                                  <option value="supervisor">Superviseur</option>
                                  <option value="cashier">Caissier</option>
                                  <option value="agent">Agent de suivi</option>
                                </select>
                              ) : (
                                <span>{ROLE_LABELS[member.role]}</span>
                              )}
                            </td>
                            <td>
                              <span
                                className={
                                  member.isActive ? "status-text-ok" : "status-text-warn"
                                }
                              >
                                {member.isActive ? "Actif" : "En attente"}
                              </span>
                            </td>
                            <td className="tabular">
                              {formatDateTime(member.lastLoginAt)}
                            </td>
                            {canManageUsers && (
                              <td className="align-right">
                                <button
                                  type="button"
                                  className="text-action"
                                  disabled={isSelf}
                                  onClick={() =>
                                    void handleStaffPatch(member, {
                                      isActive: !member.isActive,
                                    })
                                  }
                                >
                                  {isSelf
                                    ? "Compte actuel"
                                    : member.isActive
                                      ? "Suspendre"
                                      : "Activer"}
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "audit" && canViewAuditAndStaff && (
          <section aria-labelledby="audit-title">
            <div className="page-header">
              <div>
                <p className="kicker">Traçabilité &amp; Sécurité</p>
                <h1 id="audit-title" className="section-heading">
                  Journal d&apos;audit
                </h1>
                <div className="meta-line">
                  <span>Enregistrements en ajout seul</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular">{filteredAuditLogs.length} événements</span>
                </div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={async () => {
                  setAuditLoading(true);
                  try {
                    const res = await fetchAuditLogs(60);
                    setAuditLogs(res.logs);
                  } finally {
                    setAuditLoading(false);
                  }
                }}
              >
                Actualiser
              </button>
            </div>

            <div className="surface-panel">
              <div className="toolbar-row">
                <input
                  type="search"
                  className="search-input"
                  placeholder="Filtrer par action, e-mail ou table…"
                  value={auditQuery}
                  onChange={(e) => setAuditQuery(e.target.value)}
                />
              </div>

              {auditLoading ? (
                <p className="muted-copy">Chargement du journal d&apos;audit…</p>
              ) : filteredAuditLogs.length === 0 ? (
                <p className="muted-copy">Aucun événement enregistré.</p>
              ) : (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Horodatage</th>
                        <th>Acteur</th>
                        <th>Action</th>
                        <th>Cible</th>
                        <th>Détails</th>
                        <th>IP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAuditLogs.map((entry) => (
                        <tr key={entry.id}>
                          <td className="tabular">{formatDateTime(entry.createdAt)}</td>
                          <td>{entry.actorEmail ?? "Système"}</td>
                          <td>{ACTION_LABELS[entry.action] ?? entry.action}</td>
                          <td className="mono-text">
                            {entry.targetTable
                              ? `${entry.targetTable}${entry.targetId ? `#${entry.targetId}` : ""}`
                              : "—"}
                          </td>
                          <td className="details-cell">{formatDetails(entry.details)}</td>
                          <td className="mono-text">{entry.ipAddress ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "settings" && (
          <section aria-labelledby="settings-title">
            <div className="page-header">
              <div>
                <p className="kicker">Politique financière confirmée</p>
                <h1 id="settings-title" className="section-heading">
                  Paramètres de la coopérative
                </h1>
                <div className="meta-line">
                  <span>
                    {canManageUsers
                      ? "Lecture et modification (administrateur)"
                      : "Consultation seule"}
                  </span>
                </div>
              </div>
            </div>

            <div className="surface-panel">
              {settingsLoading ? (
                <p className="muted-copy">Chargement des paramètres…</p>
              ) : (
                <div className="table-scroll">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Clé</th>
                        <th>Règle métier</th>
                        <th className="align-right">Valeur</th>
                        <th>Mis à jour</th>
                        {canManageUsers && <th className="align-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {settings.map((item) => {
                        const isEditing = editingKey === item.key;
                        return (
                          <tr key={item.key}>
                            <td className="mono-text">{item.key}</td>
                            <td>{item.description}</td>
                            <td className="align-right mono-text tabular">
                              {isEditing ? (
                                <input
                                  type="text"
                                  className="inline-input"
                                  value={editingValue}
                                  onChange={(e) => setEditingValue(e.target.value)}
                                />
                              ) : (
                                item.value
                              )}
                            </td>
                            <td className="tabular">{formatDateTime(item.updatedAt)}</td>
                            {canManageUsers && (
                              <td className="align-right">
                                {isEditing ? (
                                  <span className="inline-actions">
                                    <button
                                      type="button"
                                      className="text-action"
                                      disabled={settingSaving}
                                      onClick={() => void handleSaveSetting(item.key)}
                                    >
                                      Enregistrer
                                    </button>
                                    <button
                                      type="button"
                                      className="text-action-muted"
                                      onClick={() => {
                                        setEditingKey(null);
                                        setEditingValue("");
                                      }}
                                    >
                                      Annuler
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className="text-action"
                                    onClick={() => {
                                      setEditingKey(item.key);
                                      setEditingValue(item.value);
                                    }}
                                  >
                                    Modifier
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
