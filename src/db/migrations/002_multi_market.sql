BEGIN;

-- UUID üretimi için gerekli PostgreSQL eklentisi.
CREATE EXTENSION IF NOT EXISTS pgcrypto;


-- =========================================================
-- MARKETS
-- Sistemi kullanan marketleri tutar.
-- =========================================================

CREATE TABLE IF NOT EXISTS markets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(255) NOT NULL,

    -- Sistem içinde benzersiz market kodu.
    -- Örnek:
    -- UGUR_MARKET
    -- SAHIN_MARKET
    code VARCHAR(50) NOT NULL,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT markets_name_not_empty
        CHECK (
            LENGTH(TRIM(name)) > 0
        ),

    CONSTRAINT markets_code_not_empty
        CHECK (
            LENGTH(TRIM(code)) >= 2
        )
);


-- Market kodu büyük/küçük harf fark etmeksizin benzersizdir.
CREATE UNIQUE INDEX IF NOT EXISTS
    markets_code_unique_lower_idx
ON markets (
    LOWER(code)
);


CREATE INDEX IF NOT EXISTS
    markets_is_active_idx
ON markets (
    is_active
);


-- =========================================================
-- VARSAYILAN MARKET
-- Eski kullanıcılar ve eski sync kayıtları için kullanılır.
-- =========================================================

INSERT INTO markets (
    name,
    code,
    is_active
)
VALUES (
    'Varsayılan Market',
    'DEFAULT_MARKET',
    TRUE
)
ON CONFLICT DO NOTHING;


-- =========================================================
-- USERS TABLOSUNA MARKET BAĞLANTISI
-- Her kullanıcı yalnızca bir markete bağlıdır.
-- =========================================================

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS market_id UUID;


-- Eski kullanıcıları varsayılan markete bağlar.
UPDATE users
SET market_id = (
    SELECT id
    FROM markets
    WHERE LOWER(code) = LOWER('DEFAULT_MARKET')
    LIMIT 1
)
WHERE market_id IS NULL;


-- Foreign key daha önce eklenmediyse eklenir.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE
            conname = 'users_market_fk'
            AND conrelid = 'users'::REGCLASS
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT users_market_fk
            FOREIGN KEY (market_id)
            REFERENCES markets(id)
            ON DELETE RESTRICT;
    END IF;
END;
$$;


-- Bundan sonra her kullanıcı bir markete bağlı olmak zorunda.
ALTER TABLE users
    ALTER COLUMN market_id SET NOT NULL;


CREATE INDEX IF NOT EXISTS
    users_market_id_idx
ON users (
    market_id
);


CREATE INDEX IF NOT EXISTS
    users_market_active_idx
ON users (
    market_id,
    is_active
);


-- Kullanıcı adı global olarak benzersiz kalır.
-- 001_initial_schema.sql içindeki:
--
-- users_username_unique_lower_idx
--
-- değiştirilmez.


-- =========================================================
-- PRODUCTS
-- Her marketin ayrı ürün listesini tutar.
--
-- Aynı barkod:
-- - Uğur Market'te 50 TL
-- - Şahin Market'te 58 TL
--
-- olabilir.
-- =========================================================

CREATE TABLE IF NOT EXISTS products (
    -- Desktop uygulamadaki ürün UUID'siyle aynı olabilir.
    id UUID PRIMARY KEY,

    market_id UUID NOT NULL,

    barcode VARCHAR(100) NOT NULL,

    name VARCHAR(255) NOT NULL,

    -- Tutarlar kuruş cinsinden saklanır.
    -- Örnek:
    -- 50,00 TL = 5000 kuruş
    sale_price_kurus BIGINT NOT NULL,

    purchase_price_kurus BIGINT NOT NULL DEFAULT 0,

    unit VARCHAR(30) NOT NULL DEFAULT 'ADET',

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT products_market_fk
        FOREIGN KEY (market_id)
        REFERENCES markets(id)
        ON DELETE RESTRICT,

    CONSTRAINT products_barcode_not_empty
        CHECK (
            LENGTH(TRIM(barcode)) > 0
        ),

    CONSTRAINT products_name_not_empty
        CHECK (
            LENGTH(TRIM(name)) > 0
        ),

    CONSTRAINT products_sale_price_check
        CHECK (
            sale_price_kurus >= 0
        ),

    CONSTRAINT products_purchase_price_check
        CHECK (
            purchase_price_kurus >= 0
        ),

    CONSTRAINT products_unit_not_empty
        CHECK (
            LENGTH(TRIM(unit)) > 0
        )
);


-- Aynı barkod aynı markette yalnızca bir kez bulunabilir.
-- Ancak farklı marketlerde aynı barkod bulunabilir.
CREATE UNIQUE INDEX IF NOT EXISTS
    products_market_barcode_unique_idx
ON products (
    market_id,
    barcode
);


CREATE INDEX IF NOT EXISTS
    products_market_id_idx
ON products (
    market_id
);


CREATE INDEX IF NOT EXISTS
    products_market_active_idx
ON products (
    market_id,
    is_active
);


CREATE INDEX IF NOT EXISTS
    products_market_name_idx
ON products (
    market_id,
    name
);


CREATE INDEX IF NOT EXISTS
    products_barcode_idx
ON products (
    barcode
);


-- =========================================================
-- SYNC EVENTS TABLOSUNA MARKET BAĞLANTISI
-- Ürün ve satış eventlerinin hangi markete ait olduğunu tutar.
-- =========================================================

ALTER TABLE sync_events
    ADD COLUMN IF NOT EXISTS market_id UUID;


-- Eski sync kayıtlarının marketini,
-- kaydı oluşturan kullanıcının marketinden alır.
UPDATE sync_events AS se
SET market_id = u.market_id
FROM users AS u
WHERE
    se.user_id = u.id
    AND se.market_id IS NULL;


-- Foreign key daha önce eklenmediyse eklenir.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE
            conname = 'sync_events_market_fk'
            AND conrelid = 'sync_events'::REGCLASS
    ) THEN
        ALTER TABLE sync_events
            ADD CONSTRAINT sync_events_market_fk
            FOREIGN KEY (market_id)
            REFERENCES markets(id)
            ON DELETE RESTRICT;
    END IF;
END;
$$;


-- Eski kayıtlar kullanıcının marketiyle doldurulduğu için
-- market_id zorunlu yapılabilir.
ALTER TABLE sync_events
    ALTER COLUMN market_id SET NOT NULL;


CREATE INDEX IF NOT EXISTS
    sync_events_market_id_idx
ON sync_events (
    market_id
);


CREATE INDEX IF NOT EXISTS
    sync_events_market_status_idx
ON sync_events (
    market_id,
    status
);


CREATE INDEX IF NOT EXISTS
    sync_events_market_type_idx
ON sync_events (
    market_id,
    event_type
);


CREATE INDEX IF NOT EXISTS
    sync_events_market_received_at_idx
ON sync_events (
    market_id,
    received_at
);


-- =========================================================
-- UPDATED_AT TRIGGERLARI
-- 001_initial_schema.sql içindeki set_updated_at()
-- fonksiyonunu kullanır.
-- =========================================================

DROP TRIGGER IF EXISTS
    markets_set_updated_at
ON markets;


CREATE TRIGGER markets_set_updated_at
BEFORE UPDATE ON markets
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();


DROP TRIGGER IF EXISTS
    products_set_updated_at
ON products;


CREATE TRIGGER products_set_updated_at
BEFORE UPDATE ON products
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();


-- =========================================================
-- MIGRATION KAYDI
-- =========================================================

INSERT INTO schema_migrations (
    migration_name
)
VALUES (
    '002_multi_market.sql'
)
ON CONFLICT (migration_name) DO NOTHING;


COMMIT;