CREATE TABLE IF NOT EXISTS markets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name VARCHAR(255) NOT NULL,

    code VARCHAR(50) NOT NULL UNIQUE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


ALTER TABLE users
ADD COLUMN IF NOT EXISTS market_id UUID;

ALTER TABLE devices
ADD COLUMN IF NOT EXISTS market_id UUID;

ALTER TABLE sessions
ADD COLUMN IF NOT EXISTS market_id UUID;

ALTER TABLE sync_events
ADD COLUMN IF NOT EXISTS market_id UUID;


ALTER TABLE users
ADD CONSTRAINT users_market_fk
FOREIGN KEY (market_id)
REFERENCES markets(id)
ON DELETE RESTRICT;


ALTER TABLE devices
ADD CONSTRAINT devices_market_fk
FOREIGN KEY (market_id)
REFERENCES markets(id)
ON DELETE RESTRICT;


ALTER TABLE sessions
ADD CONSTRAINT sessions_market_fk
FOREIGN KEY (market_id)
REFERENCES markets(id)
ON DELETE RESTRICT;


ALTER TABLE sync_events
ADD CONSTRAINT sync_events_market_fk
FOREIGN KEY (market_id)
REFERENCES markets(id)
ON DELETE RESTRICT;


CREATE INDEX IF NOT EXISTS idx_users_market_id
ON users(market_id);

CREATE INDEX IF NOT EXISTS idx_devices_market_id
ON devices(market_id);

CREATE INDEX IF NOT EXISTS idx_sessions_market_id
ON sessions(market_id);

CREATE INDEX IF NOT EXISTS idx_sync_events_market_id
ON sync_events(market_id);



ALTER TABLE users
ALTER COLUMN market_id SET NOT NULL;

ALTER TABLE devices
ALTER COLUMN market_id SET NOT NULL;

ALTER TABLE sessions
ALTER COLUMN market_id SET NOT NULL;

ALTER TABLE sync_events
ALTER COLUMN market_id SET NOT NULL;