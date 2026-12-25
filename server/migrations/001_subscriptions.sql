-- ============================================================================
-- Mall Marketplace — Subscriptions, Add-ons, Boosts & Multi-Channel Payments
-- PostgreSQL migration ready for production deployment
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Formules d'abonnement (valeurs modifiables par l'administration)
CREATE TABLE IF NOT EXISTS subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,           -- 'free', 'plus', 'premium'
  name VARCHAR(120) NOT NULL,
  tagline VARCHAR(255) DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,

  -- Prix web (Mobile Money) saisis séparément en USD et CDF
  price_usd_monthly NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price_usd_quarterly NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price_cdf_monthly NUMERIC(14, 2) NOT NULL DEFAULT 0,
  price_cdf_quarterly NUMERIC(14, 2) NOT NULL DEFAULT 0,

  -- Identifiants boutiques mobiles (prix réglés dans Play Console / App Store Connect)
  google_product_id_monthly VARCHAR(160) DEFAULT '',
  google_product_id_quarterly VARCHAR(160) DEFAULT '',
  apple_product_id_monthly VARCHAR(160) DEFAULT '',
  apple_product_id_quarterly VARCHAR(160) DEFAULT '',

  -- Quotas (-1 = illimité)
  max_active_listings INTEGER NOT NULL DEFAULT 5,
  max_photos_per_listing INTEGER NOT NULL DEFAULT 3,
  max_visual_searches_per_month INTEGER NOT NULL DEFAULT 5,
  included_boosts_per_month INTEGER NOT NULL DEFAULT 0,

  -- Droits fonctionnels JSONB
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Options / add-ons (Boost 24 h, Boost 7 jours, Mall+ Acheteur)
CREATE TABLE IF NOT EXISTS subscription_addons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,           -- 'boost_24h', 'boost_7d', 'buyer_plus'
  name VARCHAR(120) NOT NULL,
  description TEXT DEFAULT '',
  addon_type VARCHAR(30) NOT NULL,            -- 'consumable_boost' | 'recurring_addon'
  duration_hours INTEGER,                     -- 24, 168 (7 jours)
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  price_usd NUMERIC(12, 2) NOT NULL DEFAULT 0,
  price_cdf NUMERIC(14, 2) NOT NULL DEFAULT 0,
  google_product_id VARCHAR(160) DEFAULT '',
  apple_product_id VARCHAR(160) DEFAULT '',
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. État des canaux de paiement (jamais de clés secrètes ici)
CREATE TABLE IF NOT EXISTS payment_channels (
  code VARCHAR(40) PRIMARY KEY,               -- 'mobile_money', 'google_play', 'apple_iap', 'simulation', 'manual'
  label VARCHAR(120) NOT NULL,
  platform VARCHAR(30) NOT NULL,              -- 'web', 'android', 'ios', 'all'
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Abonnement actif lié au compte Mall (valable sur toutes les plateformes)
CREATE TABLE IF NOT EXISTS user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  plan_code VARCHAR(40) NOT NULL REFERENCES subscription_plans(code),
  channel VARCHAR(40) NOT NULL,
  billing_cycle VARCHAR(20) NOT NULL DEFAULT 'monthly', -- 'monthly' | 'quarterly' | 'none'
  status VARCHAR(20) NOT NULL DEFAULT 'active',         -- 'active' | 'grace' | 'expired' | 'cancelled' | 'refunded'
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  provider_subscription_id VARCHAR(255) DEFAULT '',
  original_transaction_id VARCHAR(255) DEFAULT '',
  purchase_token TEXT DEFAULT '',
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  grace_period_end TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  -- Snapshot figé : un nouveau prix ne modifie jamais une période déjà payée
  paid_amount NUMERIC(14, 2) DEFAULT 0,
  paid_currency VARCHAR(10) DEFAULT 'USD',
  quotas_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  reminders_sent JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_user_status ON user_subscriptions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_period_end ON user_subscriptions(current_period_end);

-- 5. Transactions (états : pending, succeeded, failed, expired, refunded)
CREATE TABLE IF NOT EXISTS subscription_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  subscription_id UUID REFERENCES user_subscriptions(id) ON DELETE SET NULL,
  item_type VARCHAR(20) NOT NULL,             -- 'plan' | 'addon'
  item_code VARCHAR(40) NOT NULL,
  billing_cycle VARCHAR(20) DEFAULT 'monthly',
  channel VARCHAR(40) NOT NULL,
  provider VARCHAR(40) NOT NULL,
  network VARCHAR(40) DEFAULT '',             -- 'mpesa' | 'orange_money' | 'airtel_money'
  phone_number VARCHAR(40) DEFAULT '',
  amount NUMERIC(14, 2) NOT NULL,
  currency VARCHAR(10) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending' | 'succeeded' | 'failed' | 'expired' | 'refunded'
  provider_reference VARCHAR(255) UNIQUE,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  reason TEXT DEFAULT '',
  price_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sub_tx_user ON subscription_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_tx_channel ON subscription_transactions(channel, status);

-- 6. Journal des webhooks (idempotence stricte)
CREATE TABLE IF NOT EXISTS subscription_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider VARCHAR(40) NOT NULL,
  event_id VARCHAR(255) NOT NULL,
  event_type VARCHAR(120) DEFAULT '',
  payload_hash VARCHAR(128) DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'processed',
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, event_id)
);

-- 7. Compteurs mensuels d'utilisation (boosts non reportés, recherches photo)
CREATE TABLE IF NOT EXISTS subscription_usage_counters (
  user_id UUID NOT NULL,
  month_key CHAR(7) NOT NULL,                 -- ex. '2026-12'
  visual_searches_used INTEGER NOT NULL DEFAULT 0,
  boosts_used INTEGER NOT NULL DEFAULT 0,
  seller_ai_used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, month_key)
);

-- 8. Boosts actifs sur les annonces
CREATE TABLE IF NOT EXISTS listing_boosts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL,
  seller_id UUID NOT NULL,
  source VARCHAR(30) NOT NULL,                -- 'plan_included' | 'addon_purchase'
  transaction_id UUID REFERENCES subscription_transactions(id) ON DELETE SET NULL,
  duration_hours INTEGER NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_listing_boosts_active ON listing_boosts(product_id, is_active, ends_at);

-- 9. Affiche promotionnelle gérée par l'admin
CREATE TABLE IF NOT EXISTS subscription_posters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(160) NOT NULL,
  subtitle TEXT DEFAULT '',
  cta_label VARCHAR(80) DEFAULT 'Découvrir les offres',
  image_url TEXT DEFAULT '',
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Journal d'audit des changements d'abonnement (qui, quand, avant, après)
CREATE TABLE IF NOT EXISTS subscription_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_username VARCHAR(120) DEFAULT '',
  target_type VARCHAR(40) NOT NULL,
  target_id VARCHAR(120) DEFAULT '',
  action VARCHAR(80) NOT NULL,
  before_state JSONB,
  after_state JSONB,
  reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Colonne sur les annonces pour masquer sans supprimer en cas de dépassement de quota
-- ALTER TABLE products ADD COLUMN IF NOT EXISTS hidden_by_quota BOOLEAN NOT NULL DEFAULT FALSE;
