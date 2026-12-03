-- =============================================================================
-- KAPOTAB — Système de Gestion de Coopérative Bancaire
-- Schema PostgreSQL Complet — Version 1.0
-- Toutes les valeurs monétaires sont en HTG (Gourde Haïtienne)
-- =============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- ENUMS
-- =============================================================================

CREATE TYPE user_role AS ENUM ('admin', 'supervisor', 'cashier', 'agent');
CREATE TYPE account_status AS ENUM ('active', 'frozen', 'closed');
CREATE TYPE transaction_type AS ENUM ('deposit', 'withdrawal', 'salary_credit', 'interest_credit', 'loan_disbursement', 'loan_repayment');
CREATE TYPE payment_method AS ENUM ('cash', 'cheque', 'transfer');
CREATE TYPE cheque_status AS ENUM ('pending', 'cleared', 'bounced');
CREATE TYPE transaction_approval_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE account_member_role AS ENUM ('primary', 'co_holder');
CREATE TYPE loan_status AS ENUM ('active', 'closed', 'defaulted');
CREATE TYPE installment_status AS ENUM ('pending', 'paid', 'late', 'partial');
CREATE TYPE call_outcome AS ENUM ('reached', 'not_reached', 'promised', 'refused');
CREATE TYPE call_status AS ENUM ('open', 'contacted', 'resolved', 'escalated');
CREATE TYPE interest_run_status AS ENUM ('pending', 'approved', 'cancelled');
CREATE TYPE interest_item_status AS ENUM ('pending', 'posted', 'skipped');
CREATE TYPE payroll_status AS ENUM ('scheduled', 'modified', 'paid', 'cancelled');
CREATE TYPE adjustment_type AS ENUM ('none', 'bonus', 'deduction', 'advance', 'raise');
CREATE TYPE livret_booklet_status AS ENUM ('active', 'full', 'lost', 'replaced');

-- =============================================================================
-- TABLE 1 — users
-- Personnel de KAPOTAB (admins, superviseurs, caissiers, agents)
-- =============================================================================

CREATE TABLE users (
    id                  SERIAL PRIMARY KEY,
    full_name           VARCHAR(150)        NOT NULL,
    username            VARCHAR(50)         NOT NULL UNIQUE,
    password_hash       TEXT                NOT NULL,
    role                user_role           NOT NULL,
    phone               VARCHAR(20),
    email               VARCHAR(150),
    is_active           BOOLEAN             NOT NULL DEFAULT TRUE,
    member_id           INTEGER,            -- lien optionnel si l'employé est aussi membre
    created_at          TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    last_login          TIMESTAMPTZ
);

COMMENT ON TABLE users IS 'Comptes du personnel KAPOTAB. member_id est NULL si l''employé n''a pas de compte membre.';
COMMENT ON COLUMN users.member_id IS 'Lien optionnel vers members.id — renseigné si l''employé est aussi client KAPOTAB.';

-- =============================================================================
-- TABLE 2 — members
-- Clients de KAPOTAB
-- =============================================================================

CREATE TABLE members (
    id                      SERIAL PRIMARY KEY,
    account_number          VARCHAR(50)     NOT NULL UNIQUE,   -- format à confirmer avec KAPOTAB
    full_name               VARCHAR(150)    NOT NULL,
    nif                     VARCHAR(50)     UNIQUE,            -- identifiant fiscal
    cin                     VARCHAR(50)     UNIQUE,            -- carte d'identité nationale
    phone_primary           VARCHAR(20)     NOT NULL,
    phone_secondary         VARCHAR(20),
    email                   VARCHAR(150),
    home_address            TEXT,
    business_address        TEXT,
    emergency_contact_name  VARCHAR(150),
    emergency_contact_phone VARCHAR(20),
    id_document_url         TEXT            NOT NULL,          -- PDF ou photo — requis à la création
    date_joined             DATE            NOT NULL DEFAULT CURRENT_DATE,
    is_active               BOOLEAN         NOT NULL DEFAULT TRUE,
    created_by              INTEGER         REFERENCES users(id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE members IS 'Profils clients KAPOTAB. NIF et CIN sont uniques. Document d''identité obligatoire.';
COMMENT ON COLUMN members.account_number IS 'Numéro de compte unique — format basé sur l''ID de registration KAPOTAB (à confirmer).';
COMMENT ON COLUMN members.id_document_url IS 'URL vers le document d''identité numérisé (PDF ou photo). Requis à la création du compte.';

-- =============================================================================
-- TABLE 3 — accounts
-- Comptes épargne
-- =============================================================================

CREATE TABLE accounts (
    id                      SERIAL PRIMARY KEY,
    balance                 NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    frozen_amount           NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    savings_interest_rate   NUMERIC(8,6)    NOT NULL DEFAULT 0.000030, -- 0.003% mensuel
    status                  account_status  NOT NULL DEFAULT 'active',
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    closed_at               TIMESTAMPTZ,
    reopened_at             TIMESTAMPTZ,

    CONSTRAINT chk_balance_non_negative        CHECK (balance >= 0),
    CONSTRAINT chk_frozen_amount_valid         CHECK (frozen_amount >= 0),
    CONSTRAINT chk_frozen_lte_balance          CHECK (frozen_amount <= balance)
);

-- Colonne calculée — solde disponible
COMMENT ON COLUMN accounts.frozen_amount IS 'Montant gelé par un superviseur (garantie prêt). Solde disponible = balance - frozen_amount.';
COMMENT ON COLUMN accounts.savings_interest_rate IS 'Taux d''intérêt mensuel sur l''épargne. Défaut: 0.003% (0.000030).';

-- =============================================================================
-- TABLE 4 — account_members
-- Liaison many-to-many membres ↔ comptes
-- =============================================================================

CREATE TABLE account_members (
    id              SERIAL PRIMARY KEY,
    account_id      INTEGER             NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    member_id       INTEGER             NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    role            account_member_role NOT NULL DEFAULT 'primary',
    withdrawal_limit NUMERIC(15,2),     -- NULL = pas de limite (titulaire principal)
    added_at        TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    added_by        INTEGER             REFERENCES users(id) ON DELETE SET NULL,

    CONSTRAINT uq_account_member UNIQUE (account_id, member_id)
);

COMMENT ON TABLE account_members IS 'Un compte peut avoir plusieurs membres. Un membre peut avoir plusieurs comptes.';
COMMENT ON COLUMN account_members.withdrawal_limit IS '25,000 HTG pour les co-titulaires. NULL = aucune limite (titulaire principal).';
COMMENT ON COLUMN account_members.role IS 'primary = titulaire principal, co_holder = co-titulaire avec limite de retrait.';

-- =============================================================================
-- TABLE 5 — transactions
-- Tous les mouvements financiers (dépôts, retraits, etc.)
-- =============================================================================

CREATE TABLE transactions (
    id                          SERIAL PRIMARY KEY,
    account_id                  INTEGER                     NOT NULL REFERENCES accounts(id),
    type                        transaction_type            NOT NULL,
    amount                      NUMERIC(15,2)               NOT NULL,
    balance_after               NUMERIC(15,2)               NOT NULL,   -- snapshot solde après opération
    payment_method              payment_method              NOT NULL DEFAULT 'cash',

    -- Chèques (si KAPOTAB accepte — à confirmer)
    cheque_number               VARCHAR(50),
    cheque_bank                 VARCHAR(100),
    cheque_date                 DATE,
    cheque_status               cheque_status,
    cleared_at                  TIMESTAMPTZ,

    -- Traçabilité
    initiated_by_member_id      INTEGER                     REFERENCES members(id),
    processed_by                INTEGER                     REFERENCES users(id),
    note                        TEXT,

    -- Autorisation co-titulaire (>25,000 HTG)
    requires_approval           BOOLEAN                     NOT NULL DEFAULT FALSE,
    approval_status             transaction_approval_status,
    approved_by                 INTEGER                     REFERENCES users(id),
    approval_note               TEXT,
    approved_at                 TIMESTAMPTZ,

    -- Annulation
    voided                      BOOLEAN                     NOT NULL DEFAULT FALSE,
    voided_by                   INTEGER                     REFERENCES users(id),
    voided_at                   TIMESTAMPTZ,
    void_reason                 TEXT,

    created_at                  TIMESTAMPTZ                 NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_amount_positive CHECK (amount > 0),
    CONSTRAINT chk_balance_after_non_negative CHECK (balance_after >= 0)
);

COMMENT ON TABLE transactions IS 'Tous les mouvements financiers. Chaque ligne est immuable — annulation via voided=TRUE uniquement.';
COMMENT ON COLUMN transactions.balance_after IS 'Snapshot du solde du compte au moment de la transaction. Ne jamais recalculer rétroactivement.';

-- =============================================================================
-- TABLE 6 — loans
-- Dossiers de prêts
-- =============================================================================

CREATE TABLE loans (
    id                      SERIAL PRIMARY KEY,
    member_id               INTEGER         NOT NULL REFERENCES members(id),
    principal_amount        NUMERIC(15,2)   NOT NULL,
    monthly_interest_rate   NUMERIC(6,4)    NOT NULL DEFAULT 0.0300,    -- 3%
    monthly_payment         NUMERIC(15,2)   NOT NULL,  -- (principal/12) + (principal*0.03)
    total_payable           NUMERIC(15,2)   NOT NULL,  -- monthly_payment * 12
    total_paid              NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    total_penalties         NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    disbursement_date       DATE            NOT NULL,
    status                  loan_status     NOT NULL DEFAULT 'active',
    approved_by             INTEGER         REFERENCES users(id),
    disbursed_by            INTEGER         REFERENCES users(id),
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    closed_at               TIMESTAMPTZ,
    notes                   TEXT,

    CONSTRAINT chk_principal_positive          CHECK (principal_amount > 0),
    CONSTRAINT chk_monthly_payment_positive    CHECK (monthly_payment > 0),
    CONSTRAINT chk_total_payable_positive      CHECK (total_payable > 0)
);

COMMENT ON TABLE loans IS 'Chaque ligne représente un dossier de prêt. monthly_payment = (principal/12) + (principal*0.03).';
COMMENT ON COLUMN loans.monthly_interest_rate IS 'Taux fixe mensuel sur le montant initial. Défaut 3% (0.0300).';

-- =============================================================================
-- TABLE 7 — loan_schedule
-- Échéancier des 12 versements par prêt
-- =============================================================================

CREATE TABLE loan_schedule (
    id                      SERIAL PRIMARY KEY,
    loan_id                 INTEGER             NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
    installment_number      SMALLINT            NOT NULL,   -- 1 à 12
    due_date                DATE                NOT NULL,
    principal_due           NUMERIC(15,2)       NOT NULL,
    interest_due            NUMERIC(15,2)       NOT NULL,
    total_due               NUMERIC(15,2)       NOT NULL,
    adjusted_total_due      NUMERIC(15,2),                  -- si paiement partiel précédent
    adjusted_interest_rate  NUMERIC(6,4),                   -- si escalade intérêt (à confirmer)
    status                  installment_status  NOT NULL DEFAULT 'pending',
    paid_at                 TIMESTAMPTZ,

    CONSTRAINT uq_loan_installment      UNIQUE (loan_id, installment_number),
    CONSTRAINT chk_installment_range    CHECK (installment_number BETWEEN 1 AND 12),
    CONSTRAINT chk_total_due_positive   CHECK (total_due > 0)
);

COMMENT ON TABLE loan_schedule IS '12 lignes générées automatiquement à la création de chaque prêt.';
COMMENT ON COLUMN loan_schedule.adjusted_total_due IS 'Montant ajusté si paiement partiel au mois précédent. NULL = pas d''ajustement.';
COMMENT ON COLUMN loan_schedule.adjusted_interest_rate IS 'Taux escaladé en cas de paiement partiel répété. Formule exacte à confirmer avec KAPOTAB.';

-- =============================================================================
-- TABLE 8 — loan_payments
-- Paiements effectivement reçus
-- =============================================================================

CREATE TABLE loan_payments (
    id                  SERIAL PRIMARY KEY,
    loan_id             INTEGER         NOT NULL REFERENCES loans(id),
    schedule_id         INTEGER         NOT NULL REFERENCES loan_schedule(id),
    amount_paid         NUMERIC(15,2)   NOT NULL,
    payment_date        DATE            NOT NULL DEFAULT CURRENT_DATE,
    days_late           INTEGER         NOT NULL DEFAULT 0,
    penalty_applied     NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    is_partial          BOOLEAN         NOT NULL DEFAULT FALSE,
    received_by         INTEGER         REFERENCES users(id),
    note                TEXT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_amount_paid_positive CHECK (amount_paid > 0),
    CONSTRAINT chk_days_late_non_negative CHECK (days_late >= 0),
    CONSTRAINT chk_penalty_non_negative CHECK (penalty_applied >= 0)
);

COMMENT ON TABLE loan_payments IS 'Chaque paiement reçu sur un prêt. Lié à une ligne d''échéancier spécifique.';

-- =============================================================================
-- TABLE 9 — penalties
-- Journal des pénalités journalières
-- =============================================================================

CREATE TABLE penalties (
    id                  SERIAL PRIMARY KEY,
    loan_id             INTEGER         NOT NULL REFERENCES loans(id),
    schedule_id         INTEGER         NOT NULL REFERENCES loan_schedule(id),
    member_id           INTEGER         NOT NULL REFERENCES members(id),
    days_overdue        INTEGER         NOT NULL DEFAULT 0,
    grace_period_days   SMALLINT        NOT NULL DEFAULT 5,
    amount_per_day      NUMERIC(10,2)   NOT NULL DEFAULT 50.00,    -- 50 HTG/jour
    total_penalty       NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    is_paid             BOOLEAN         NOT NULL DEFAULT FALSE,
    paid_at             TIMESTAMPTZ,
    calculated_at       DATE            NOT NULL DEFAULT CURRENT_DATE,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_days_overdue_non_negative    CHECK (days_overdue >= 0),
    CONSTRAINT chk_amount_per_day_positive      CHECK (amount_per_day > 0),
    CONSTRAINT chk_total_penalty_non_negative   CHECK (total_penalty >= 0)
);

COMMENT ON TABLE penalties IS 'Pénalités journalières calculées automatiquement après la période de grâce de 5 jours.';
COMMENT ON COLUMN penalties.amount_per_day IS '50 HTG par jour de retard. Configurable via system_settings.';

-- =============================================================================
-- TABLE 10 — call_list
-- Suivi des emprunteurs délinquants
-- =============================================================================

CREATE TABLE call_list (
    id                          SERIAL PRIMARY KEY,
    loan_id                     INTEGER         NOT NULL REFERENCES loans(id),
    member_id                   INTEGER         NOT NULL REFERENCES members(id),
    generated_at                DATE            NOT NULL DEFAULT CURRENT_DATE,
    status                      call_status     NOT NULL DEFAULT 'open',
    assigned_to                 INTEGER         REFERENCES users(id),
    call_outcome                call_outcome,
    call_notes                  TEXT,
    promised_payment_date       DATE,
    promise_kept                BOOLEAN,
    promise_checked_at          TIMESTAMPTZ,    -- quand le système a vérifié la promesse
    last_updated                TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE call_list IS 'Pool de suivi des emprunteurs en retard. Généré automatiquement par le scheduler journalier.';
COMMENT ON COLUMN call_list.promised_payment_date IS 'Date promise par le membre. Si dépassée sans paiement → pénalité automatique.';
COMMENT ON COLUMN call_list.promise_kept IS 'NULL = non encore vérifié. TRUE = paiement reçu avant date promise. FALSE = promesse non tenue.';

-- =============================================================================
-- TABLE 11 — vault
-- Réconciliation du coffre journalier
-- =============================================================================

CREATE TABLE vault (
    id                          SERIAL PRIMARY KEY,
    date                        DATE            NOT NULL UNIQUE,
    opening_balance             NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    total_deposits              NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    total_withdrawals           NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    total_loan_disbursements    NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    total_loan_repayments       NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    total_salary_credits        NUMERIC(15,2)   NOT NULL DEFAULT 0.00,
    closing_balance             NUMERIC(15,2),
    expected_closing_balance    NUMERIC(15,2),  -- calculé: ouverture + dépôts - retraits - décaissements + remboursements
    discrepancy                 NUMERIC(15,2),  -- closing_balance - expected_closing_balance
    is_closed                   BOOLEAN         NOT NULL DEFAULT FALSE,
    closed_by                   INTEGER         REFERENCES users(id),
    closed_at                   TIMESTAMPTZ,
    notes                       TEXT,
    created_at                  TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE vault IS 'Une ligne par jour. Clôturé manuellement par le caissier, validé par le superviseur.';
COMMENT ON COLUMN vault.discrepancy IS 'Écart entre solde physique déclaré et solde calculé. 0 = pas d''écart.';

-- =============================================================================
-- TABLE 12 — livret
-- Grand livre numérique par compte (passbook ledger)
-- =============================================================================

CREATE TABLE livret (
    id                  SERIAL PRIMARY KEY,
    account_id          INTEGER         NOT NULL REFERENCES accounts(id),
    member_id           INTEGER         NOT NULL REFERENCES members(id),
    transaction_id      INTEGER         REFERENCES transactions(id),
    loan_payment_id     INTEGER         REFERENCES loan_payments(id),
    entry_date          DATE            NOT NULL DEFAULT CURRENT_DATE,
    description         TEXT            NOT NULL,
    debit               NUMERIC(15,2),
    credit              NUMERIC(15,2),
    running_balance     NUMERIC(15,2)   NOT NULL,
    printed             BOOLEAN         NOT NULL DEFAULT FALSE,
    printed_at          TIMESTAMPTZ,
    printed_by          INTEGER         REFERENCES users(id),
    page_number         SMALLINT,
    line_number         SMALLINT,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_debit_or_credit CHECK (
        (debit IS NOT NULL AND credit IS NULL) OR
        (debit IS NULL AND credit IS NOT NULL)
    )
);

COMMENT ON TABLE livret IS 'Grand livre numérique par compte. Une ligne par opération. Base pour l''impression du livret physique.';
COMMENT ON COLUMN livret.printed IS 'FALSE = ligne à imprimer. TRUE = déjà imprimée sur le carnet physique.';
COMMENT ON COLUMN livret.page_number IS 'Page du carnet passbook sur laquelle cette ligne a été imprimée.';
COMMENT ON COLUMN livret.line_number IS 'Numéro de ligne sur la page. Déterminé par l''imprimante passbook (Epson PLQ-50).';

-- =============================================================================
-- TABLE 13 — livret_booklets
-- Gestion des carnets passbook physiques
-- =============================================================================

CREATE TABLE livret_booklets (
    id              SERIAL PRIMARY KEY,
    account_id      INTEGER                 NOT NULL REFERENCES accounts(id),
    booklet_number  SMALLINT                NOT NULL,   -- 1er carnet, 2ème, etc.
    total_pages     SMALLINT                NOT NULL DEFAULT 20,
    lines_per_page  SMALLINT                NOT NULL DEFAULT 20,
    lines_used      SMALLINT                NOT NULL DEFAULT 0,
    status          livret_booklet_status   NOT NULL DEFAULT 'active',
    issued_at       DATE                    NOT NULL DEFAULT CURRENT_DATE,
    issued_by       INTEGER                 REFERENCES users(id),
    replaced_by     INTEGER                 REFERENCES livret_booklets(id),  -- si perdu ou plein
    created_at      TIMESTAMPTZ             NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_account_booklet_number UNIQUE (account_id, booklet_number),
    CONSTRAINT chk_total_pages_positive  CHECK (total_pages > 0),
    CONSTRAINT chk_lines_per_page_positive CHECK (lines_per_page > 0),
    CONSTRAINT chk_lines_used_valid CHECK (lines_used <= total_pages * lines_per_page)
);

COMMENT ON TABLE livret_booklets IS 'Gestion physique des carnets passbook. lines_remaining = (total_pages * lines_per_page) - lines_used.';
COMMENT ON COLUMN livret_booklets.replaced_by IS 'Référence vers le nouveau carnet si celui-ci est plein ou perdu.';

-- =============================================================================
-- TABLE 14 — audit_log
-- Journal immuable de toutes les actions système
-- =============================================================================

CREATE TABLE audit_log (
    id              BIGSERIAL PRIMARY KEY,
    user_id         INTEGER         REFERENCES users(id),
    action          VARCHAR(100)    NOT NULL,    -- ex: LOAN_APPROVED, ACCOUNT_FROZEN, TRANSACTION_VOIDED
    target_table    VARCHAR(50)     NOT NULL,
    target_id       INTEGER,
    before_value    JSONB,
    after_value     JSONB,
    ip_address      INET,
    timestamp       TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- Audit log = append-only. Aucune UPDATE ni DELETE autorisée.
COMMENT ON TABLE audit_log IS 'Journal immuable. Jamais de UPDATE ou DELETE sur cette table. BIGSERIAL pour volume élevé.';
COMMENT ON COLUMN audit_log.action IS 'Code action en MAJUSCULES. Ex: LOAN_APPROVED, ACCOUNT_FROZEN, BALANCE_FROZEN, TRANSACTION_VOIDED.';

-- =============================================================================
-- TABLE 15 — interest_runs
-- En-tête des batches d'intérêts épargne mensuels
-- =============================================================================

CREATE TABLE interest_runs (
    id                      SERIAL PRIMARY KEY,
    run_date                DATE                    NOT NULL,   -- mois concerné
    generated_at            TIMESTAMPTZ             NOT NULL DEFAULT NOW(),
    eligible_count          INTEGER                 NOT NULL DEFAULT 0,
    total_amount_to_post    NUMERIC(15,2)           NOT NULL DEFAULT 0.00,
    min_balance_required    NUMERIC(15,2)           NOT NULL DEFAULT 25000.00,
    status                  interest_run_status     NOT NULL DEFAULT 'pending',
    approved_by             INTEGER                 REFERENCES users(id),
    approved_at             TIMESTAMPTZ,
    cancelled_by            INTEGER                 REFERENCES users(id),
    cancelled_at            TIMESTAMPTZ,
    notes                   TEXT,

    CONSTRAINT uq_interest_run_date UNIQUE (run_date)
);

COMMENT ON TABLE interest_runs IS 'Un batch par mois. Généré automatiquement 5 jours avant la date de posting. Validé par superviseur.';
COMMENT ON COLUMN interest_runs.min_balance_required IS 'Seuil de solde minimum pour éligibilité. Défaut: 25,000 HTG.';

-- =============================================================================
-- TABLE 16 — interest_run_items
-- Détail par compte des intérêts à créditer
-- =============================================================================

CREATE TABLE interest_run_items (
    id                  SERIAL PRIMARY KEY,
    run_id              INTEGER                 NOT NULL REFERENCES interest_runs(id) ON DELETE CASCADE,
    account_id          INTEGER                 NOT NULL REFERENCES accounts(id),
    member_id           INTEGER                 NOT NULL REFERENCES members(id),
    balance_snapshot    NUMERIC(15,2)           NOT NULL,   -- solde au moment du calcul
    interest_rate       NUMERIC(8,6)            NOT NULL,   -- taux appliqué
    interest_amount     NUMERIC(15,2)           NOT NULL,
    status              interest_item_status    NOT NULL DEFAULT 'pending',
    posted_at           TIMESTAMPTZ,
    transaction_id      INTEGER                 REFERENCES transactions(id),    -- créé au moment du posting

    CONSTRAINT uq_run_account UNIQUE (run_id, account_id),
    CONSTRAINT chk_interest_amount_positive CHECK (interest_amount > 0)
);

COMMENT ON TABLE interest_run_items IS 'Une ligne par compte éligible dans le batch. transaction_id renseigné après validation superviseur.';

-- =============================================================================
-- TABLE 17 — system_settings
-- Paramètres globaux configurables par l'admin
-- =============================================================================

CREATE TABLE system_settings (
    id              SERIAL PRIMARY KEY,
    key             VARCHAR(100)    NOT NULL UNIQUE,
    value           TEXT            NOT NULL,
    description     TEXT,
    updated_by      INTEGER         REFERENCES users(id),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE system_settings IS 'Paramètres globaux. Modifiables par admin sans redéploiement. Consultables par tous les rôles (lecture seule).';

-- =============================================================================
-- TABLE 18 — member_limits
-- Limites personnalisées par membre (priment sur system_settings)
-- =============================================================================

CREATE TABLE member_limits (
    id          SERIAL PRIMARY KEY,
    member_id   INTEGER         NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    limit_key   VARCHAR(100)    NOT NULL,   -- correspond aux clés de system_settings
    value       NUMERIC(15,2)   NOT NULL,
    reason      TEXT,
    set_by      INTEGER         REFERENCES users(id),
    valid_from  DATE            NOT NULL DEFAULT CURRENT_DATE,
    valid_until DATE,           -- NULL = permanent
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_member_limit_key_active UNIQUE (member_id, limit_key, valid_from)
);

COMMENT ON TABLE member_limits IS 'Surcharge des limites globales pour un membre spécifique. Logique: member_limits > system_settings > aucune limite.';
COMMENT ON COLUMN member_limits.valid_until IS 'NULL = limite permanente. Date = limite temporaire (ex: période de restriction).';

-- =============================================================================
-- TABLE 19 — payroll
-- Instructions de paiement mensuel des employés
-- =============================================================================

CREATE TABLE payroll (
    id                  SERIAL PRIMARY KEY,
    user_id             INTEGER             NOT NULL REFERENCES users(id),
    member_id           INTEGER             NOT NULL REFERENCES members(id),
    account_id          INTEGER             NOT NULL REFERENCES accounts(id),
    pay_period          DATE                NOT NULL,   -- ex: 2026-03-01 = Mars 2026
    base_amount         NUMERIC(15,2)       NOT NULL,
    adjusted_amount     NUMERIC(15,2),                  -- si modifié par superviseur/admin
    adjustment_type     adjustment_type     NOT NULL DEFAULT 'none',
    adjustment_reason   TEXT,
    is_advance          BOOLEAN             NOT NULL DEFAULT FALSE,
    advance_deduction   NUMERIC(15,2),      -- montant à déduire du prochain salaire
    scheduled_date      DATE                NOT NULL,
    adjusted_date       DATE,               -- si date modifiée
    status              payroll_status      NOT NULL DEFAULT 'scheduled',
    modified_by         INTEGER             REFERENCES users(id),
    modified_at         TIMESTAMPTZ,
    processed_by        INTEGER             REFERENCES users(id),
    paid_at             TIMESTAMPTZ,
    transaction_id      INTEGER             REFERENCES transactions(id),
    notes               TEXT,
    created_at          TIMESTAMPTZ         NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_payroll_user_period UNIQUE (user_id, pay_period, is_advance)
);

COMMENT ON TABLE payroll IS 'Généré automatiquement chaque mois via employee_salary. Modifiable par admin ou superviseur avant la date d''exécution.';
COMMENT ON COLUMN payroll.adjusted_amount IS 'Montant final si modifié. final_amount = COALESCE(adjusted_amount, base_amount).';
COMMENT ON COLUMN payroll.is_advance IS 'TRUE = avance sur salaire hors-cycle. Déclenche advance_deduction sur le prochain cycle.';

-- =============================================================================
-- TABLE 20 — employee_salary
-- Salaire de base et historique des rémunérations par employé
-- =============================================================================

CREATE TABLE employee_salary (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER         NOT NULL REFERENCES users(id),
    base_salary     NUMERIC(15,2)   NOT NULL,
    payment_day     SMALLINT        NOT NULL DEFAULT 25,    -- jour du mois
    account_id      INTEGER         NOT NULL REFERENCES accounts(id),
    effective_from  DATE            NOT NULL,
    effective_until DATE,           -- NULL = toujours actif
    set_by          INTEGER         REFERENCES users(id),
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_base_salary_positive CHECK (base_salary > 0),
    CONSTRAINT chk_payment_day_valid    CHECK (payment_day BETWEEN 1 AND 28)
);

COMMENT ON TABLE employee_salary IS 'Salaire de base par employé. Nouvelle ligne à chaque augmentation (historique préservé). effective_until NULL = actif.';
COMMENT ON COLUMN employee_salary.payment_day IS 'Jour du mois pour le versement. Limité à 28 pour éviter les problèmes de mois courts.';

-- =============================================================================
-- TABLE 21 — payroll_history
-- Historique cumulatif des versements par employé
-- =============================================================================

CREATE TABLE payroll_history (
    id                      SERIAL PRIMARY KEY,
    user_id                 INTEGER         NOT NULL REFERENCES users(id),
    member_id               INTEGER         NOT NULL REFERENCES members(id),
    payroll_id              INTEGER         NOT NULL REFERENCES payroll(id),
    pay_period              DATE            NOT NULL,
    base_amount             NUMERIC(15,2)   NOT NULL,
    adjusted_amount         NUMERIC(15,2),
    advance_amount          NUMERIC(15,2)   DEFAULT 0.00,
    deduction_amount        NUMERIC(15,2)   DEFAULT 0.00,
    bonus_amount            NUMERIC(15,2)   DEFAULT 0.00,
    final_amount_paid       NUMERIC(15,2)   NOT NULL,
    cumulative_total        NUMERIC(15,2)   NOT NULL,   -- total cumulé depuis embauche
    employment_start_date   DATE            NOT NULL,
    recorded_at             TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    recorded_by             INTEGER         REFERENCES users(id),

    CONSTRAINT uq_payroll_history_period UNIQUE (user_id, payroll_id),
    CONSTRAINT chk_final_amount_positive CHECK (final_amount_paid > 0),
    CONSTRAINT chk_cumulative_positive   CHECK (cumulative_total > 0)
);

COMMENT ON TABLE payroll_history IS 'Registre immuable de tous les versements. cumulative_total = cumul précédent + final_amount_paid.';

-- =============================================================================
-- CLÉ ÉTRANGÈRE DIFFÉRÉE — users.member_id
-- (ne peut être créée qu'après la table members)
-- =============================================================================

ALTER TABLE users
    ADD CONSTRAINT fk_users_member_id
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL;

-- =============================================================================
-- INDEX — Performance des requêtes les plus fréquentes
-- =============================================================================

-- Members
CREATE INDEX idx_members_account_number    ON members(account_number);
CREATE INDEX idx_members_nif               ON members(nif);
CREATE INDEX idx_members_cin               ON members(cin);
CREATE INDEX idx_members_full_name         ON members(full_name);
CREATE INDEX idx_members_is_active         ON members(is_active);

-- Accounts
CREATE INDEX idx_accounts_status           ON accounts(status);

-- Account Members
CREATE INDEX idx_account_members_account   ON account_members(account_id);
CREATE INDEX idx_account_members_member    ON account_members(member_id);

-- Transactions
CREATE INDEX idx_transactions_account      ON transactions(account_id);
CREATE INDEX idx_transactions_type         ON transactions(type);
CREATE INDEX idx_transactions_created_at   ON transactions(created_at);
CREATE INDEX idx_transactions_processed_by ON transactions(processed_by);
CREATE INDEX idx_transactions_requires_approval ON transactions(requires_approval) WHERE requires_approval = TRUE;

-- Loans
CREATE INDEX idx_loans_member              ON loans(member_id);
CREATE INDEX idx_loans_status              ON loans(status);
CREATE INDEX idx_loans_disbursement_date   ON loans(disbursement_date);

-- Loan Schedule
CREATE INDEX idx_loan_schedule_loan        ON loan_schedule(loan_id);
CREATE INDEX idx_loan_schedule_due_date    ON loan_schedule(due_date);
CREATE INDEX idx_loan_schedule_status      ON loan_schedule(status);

-- Loan Payments
CREATE INDEX idx_loan_payments_loan        ON loan_payments(loan_id);
CREATE INDEX idx_loan_payments_date        ON loan_payments(payment_date);

-- Penalties
CREATE INDEX idx_penalties_loan            ON penalties(loan_id);
CREATE INDEX idx_penalties_member          ON penalties(member_id);
CREATE INDEX idx_penalties_is_paid         ON penalties(is_paid);
CREATE INDEX idx_penalties_calculated_at   ON penalties(calculated_at);

-- Call List
CREATE INDEX idx_call_list_status          ON call_list(status);
CREATE INDEX idx_call_list_member          ON call_list(member_id);
CREATE INDEX idx_call_list_promised_date   ON call_list(promised_payment_date);

-- Vault
CREATE INDEX idx_vault_date                ON vault(date);

-- Livret
CREATE INDEX idx_livret_account            ON livret(account_id);
CREATE INDEX idx_livret_member             ON livret(member_id);
CREATE INDEX idx_livret_printed            ON livret(printed) WHERE printed = FALSE;
CREATE INDEX idx_livret_entry_date         ON livret(entry_date);

-- Livret Booklets
CREATE INDEX idx_livret_booklets_account   ON livret_booklets(account_id);
CREATE INDEX idx_livret_booklets_status    ON livret_booklets(status);

-- Audit Log
CREATE INDEX idx_audit_log_user            ON audit_log(user_id);
CREATE INDEX idx_audit_log_timestamp       ON audit_log(timestamp);
CREATE INDEX idx_audit_log_action          ON audit_log(action);
CREATE INDEX idx_audit_log_target          ON audit_log(target_table, target_id);

-- Interest Runs
CREATE INDEX idx_interest_runs_status      ON interest_runs(status);
CREATE INDEX idx_interest_run_items_run    ON interest_run_items(run_id);
CREATE INDEX idx_interest_run_items_status ON interest_run_items(status);

-- Payroll
CREATE INDEX idx_payroll_user              ON payroll(user_id);
CREATE INDEX idx_payroll_status            ON payroll(status);
CREATE INDEX idx_payroll_scheduled_date    ON payroll(scheduled_date);

-- Payroll History
CREATE INDEX idx_payroll_history_user      ON payroll_history(user_id);
CREATE INDEX idx_payroll_history_period    ON payroll_history(pay_period);

-- Employee Salary
CREATE INDEX idx_employee_salary_user      ON employee_salary(user_id);
CREATE INDEX idx_employee_salary_active    ON employee_salary(effective_until) WHERE effective_until IS NULL;

-- =============================================================================
-- VALEURS PAR DÉFAUT — system_settings
-- =============================================================================

INSERT INTO system_settings (key, value, description) VALUES
    ('monthly_loan_interest_rate',      '0.0300',   'Taux d''intérêt mensuel fixe sur le montant initial du prêt (3%)'),
    ('monthly_savings_interest_rate',   '0.000030', 'Taux d''intérêt mensuel sur l''épargne (0.003%)'),
    ('loan_grace_period_days',          '5',        'Nombre de jours de grâce avant application des pénalités'),
    ('penalty_per_day_htg',             '50',       'Pénalité journalière en HTG pour retard de paiement prêt'),
    ('min_balance_for_interest',        '25000',    'Solde minimum requis (HTG) pour éligibilité aux intérêts épargne'),
    ('co_holder_withdrawal_limit',      '25000',    'Limite de retrait (HTG) par opération pour les co-titulaires'),
    ('interest_posting_day',            '28',       'Jour du mois pour le crédit des intérêts épargne (à confirmer)'),
    ('interest_eligibility_notice_days','5',        'Nombre de jours avant le posting pour générer la liste d''éligibles'),
    ('max_loan_amount',                 '0',        'Montant maximum d''un prêt individuel en HTG (0 = pas de limite)'),
    ('max_daily_withdrawal_per_member', '0',        'Retrait maximum par membre par jour en HTG (0 = pas de limite)'),
    ('max_weekly_loan_disbursement',    '0',        'Total des prêts décaissables par semaine en HTG (0 = pas de limite)'),
    ('loan_term_months',                '12',       'Durée standard d''un prêt en mois'),
    ('currency_code',                   'HTG',      'Devise principale du système'),
    ('default_language',                'fr',       'Langue d''affichage par défaut');

-- =============================================================================
-- PROTECTION audit_log — Interdire UPDATE et DELETE
-- =============================================================================

CREATE OR REPLACE RULE audit_log_no_update AS
    ON UPDATE TO audit_log DO INSTEAD NOTHING;

CREATE OR REPLACE RULE audit_log_no_delete AS
    ON DELETE TO audit_log DO INSTEAD NOTHING;

-- =============================================================================
-- FONCTION — updated_at automatique
-- =============================================================================

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_members_updated_at
    BEFORE UPDATE ON members
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trigger_accounts_updated_at
    BEFORE UPDATE ON accounts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =============================================================================
-- FIN DU SCHEMA
-- 21 tables | 14 ENUMs | indexes | system_settings | protections audit_log
-- Devise: HTG | Langue code: EN | Langue affichage: FR
-- Version: 1.0 — Mars 2026
-- =============================================================================
