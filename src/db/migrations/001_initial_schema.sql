BEGIN;

-- UUID üretmek için gerekli PostgreSQL eklentisi.
CREATE EXTENSION IF NOT EXISTS pgcrypto;


-- =========================================================
-- MIGRATION TAKİP TABLOSU
-- Hangi migration dosyalarının çalıştırıldığını kaydeder.
-- =========================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
    id BIGSERIAL PRIMARY KEY,

    migration_name VARCHAR(255) NOT NULL UNIQUE,

    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =========================================================
-- USERS
-- Sunucudan giriş yapacak kullanıcılar.
-- =========================================================

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    username VARCHAR(50) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,

    role VARCHAR(20) NOT NULL DEFAULT 'OWNER',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    -- Kullanıcının şu anda yetkili olan cihazı.
    -- Foreign key, devices tablosu oluşturulduktan sonra eklenecek.
    active_device_id UUID,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT users_username_not_empty
        CHECK (LENGTH(TRIM(username)) >= 3),

    CONSTRAINT users_role_check
        CHECK (role IN ('OWNER', 'ADMIN', 'CASHIER'))
);


-- Kullanıcı adları büyük/küçük harf fark etmeksizin benzersiz.
-- market01 ve MARKET01 aynı kullanıcı kabul edilir.
CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique_lower_idx
    ON users (LOWER(username));


CREATE INDEX IF NOT EXISTS users_is_active_idx
    ON users (is_active);


-- =========================================================
-- DEVICES
-- Windows uygulamasının kurulu olduğu bilgisayarlar.
-- =========================================================

CREATE TABLE IF NOT EXISTS devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL,

    -- Windows uygulamasının ilk kurulumunda oluşturulan benzersiz değer.
    device_identifier VARCHAR(255) NOT NULL,

    -- Örnek: MARKET-KASA-01
    device_name VARCHAR(255),

    -- İşletim sistemi veya uygulama bilgileri.
    platform VARCHAR(50) DEFAULT 'WINDOWS',
    app_version VARCHAR(50),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    first_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    deactivated_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT devices_user_fk
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT devices_identifier_not_empty
        CHECK (LENGTH(TRIM(device_identifier)) > 0)
);


-- Aynı device_identifier yalnızca bir cihaz kaydına ait olabilir.
CREATE UNIQUE INDEX IF NOT EXISTS devices_identifier_unique_idx
    ON devices (device_identifier);


CREATE INDEX IF NOT EXISTS devices_user_id_idx
    ON devices (user_id);


CREATE INDEX IF NOT EXISTS devices_user_active_idx
    ON devices (user_id, is_active);


-- users.active_device_id alanını devices tablosuna bağlıyoruz.
ALTER TABLE users
    ADD CONSTRAINT users_active_device_fk
    FOREIGN KEY (active_device_id)
    REFERENCES devices(id)
    ON DELETE SET NULL;


-- =========================================================
-- SESSIONS
-- Login, refresh token ve çıkış işlemlerini yönetir.
-- =========================================================

CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL,
    device_id UUID NOT NULL,

    -- Refresh token'ın kendisi değil, hash değeri saklanır.
    refresh_token_hash VARCHAR(255) NOT NULL,

    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,

    expires_at TIMESTAMPTZ NOT NULL,

    last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    revoked_at TIMESTAMPTZ,
    revoke_reason VARCHAR(100),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sessions_user_fk
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT sessions_device_fk
        FOREIGN KEY (device_id)
        REFERENCES devices(id)
        ON DELETE CASCADE,

    CONSTRAINT sessions_expiry_check
        CHECK (expires_at > created_at)
);


CREATE INDEX IF NOT EXISTS sessions_user_id_idx
    ON sessions (user_id);


CREATE INDEX IF NOT EXISTS sessions_device_id_idx
    ON sessions (device_id);


CREATE INDEX IF NOT EXISTS sessions_active_lookup_idx
    ON sessions (user_id, device_id, is_revoked);


CREATE INDEX IF NOT EXISTS sessions_expires_at_idx
    ON sessions (expires_at);


-- =========================================================
-- SYNC EVENTS
-- Lokal uygulamadan sunucuya gönderilen senkronizasyon olayları.
-- =========================================================

CREATE TABLE IF NOT EXISTS sync_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Windows uygulamasının oluşturduğu benzersiz event kimliği.
    event_id UUID NOT NULL,

    user_id UUID NOT NULL,
    device_id UUID NOT NULL,

    -- Örnek:
    -- PRODUCT_CREATED
    -- PRODUCT_UPDATED
    -- SALE_CREATED
    -- SALE_CANCELLED
    -- STOCK_MOVEMENT_CREATED
    event_type VARCHAR(100) NOT NULL,

    -- Olayın JSON verisi.
    payload JSONB NOT NULL DEFAULT '{}'::JSONB,

    status VARCHAR(20) NOT NULL DEFAULT 'RECEIVED',

    error_message TEXT,

    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,

    CONSTRAINT sync_events_user_fk
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT sync_events_device_fk
        FOREIGN KEY (device_id)
        REFERENCES devices(id)
        ON DELETE CASCADE,

    CONSTRAINT sync_events_type_not_empty
        CHECK (LENGTH(TRIM(event_type)) > 0),

    CONSTRAINT sync_events_status_check
        CHECK (
            status IN (
                'RECEIVED',
                'PROCESSING',
                'PROCESSED',
                'FAILED'
            )
        )
);


-- Aynı event ikinci defa gönderilirse tekrar işlenmesini engeller.
CREATE UNIQUE INDEX IF NOT EXISTS sync_events_event_id_unique_idx
    ON sync_events (event_id);


CREATE INDEX IF NOT EXISTS sync_events_user_id_idx
    ON sync_events (user_id);


CREATE INDEX IF NOT EXISTS sync_events_device_id_idx
    ON sync_events (device_id);


CREATE INDEX IF NOT EXISTS sync_events_status_idx
    ON sync_events (status);


CREATE INDEX IF NOT EXISTS sync_events_received_at_idx
    ON sync_events (received_at);


CREATE INDEX IF NOT EXISTS sync_events_event_type_idx
    ON sync_events (event_type);


-- JSON payload içinde sorgu yaparsak işe yarar.
CREATE INDEX IF NOT EXISTS sync_events_payload_gin_idx
    ON sync_events
    USING GIN (payload);


-- =========================================================
-- UPDATED_AT OTOMATİK GÜNCELLEME
-- =========================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;


DROP TRIGGER IF EXISTS users_set_updated_at
    ON users;

CREATE TRIGGER users_set_updated_at
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();


DROP TRIGGER IF EXISTS devices_set_updated_at
    ON devices;

CREATE TRIGGER devices_set_updated_at
BEFORE UPDATE ON devices
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();


-- Migration çalıştı olarak işaretlenir.
INSERT INTO schema_migrations (migration_name)
VALUES ('001_initial_schema.sql')
ON CONFLICT (migration_name) DO NOTHING;


COMMIT;