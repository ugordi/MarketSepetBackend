const {
  withTransaction,
} = require("../../db/connection");

const {
  AppError,
} = require("../../middleware/errorHandler");


const ALLOWED_EVENT_TYPES = [
  "PRODUCT_CREATED",
  "PRODUCT_UPDATED",
  "PRODUCT_DELETED",
  "SALE_CREATED",
  "SALE_CANCELLED",
  "STOCK_MOVEMENT_CREATED",
];


/**
 * UUID formatını kontrol eder.
 */
function isValidUuid(value) {
  if (typeof value !== "string") {
    return false;
  }

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  return uuidPattern.test(
    value.trim()
  );
}


/**
 * Tek bir senkronizasyon olayını kontrol eder.
 */
function validateSyncEvent(event) {
  if (
    !event
    || typeof event !== "object"
  ) {
    throw new AppError(
      "Senkronizasyon olayı geçersiz.",
      400,
      "INVALID_SYNC_EVENT"
    );
  }

  if (!isValidUuid(event.eventId)) {
    throw new AppError(
      "Geçerli bir eventId gönderilmelidir.",
      400,
      "INVALID_EVENT_ID"
    );
  }

  if (
    typeof event.eventType !== "string"
    || !event.eventType.trim()
  ) {
    throw new AppError(
      "eventType zorunludur.",
      400,
      "EVENT_TYPE_REQUIRED"
    );
  }

  const normalizedEventType =
    event.eventType
      .trim()
      .toUpperCase();

  if (
    !ALLOWED_EVENT_TYPES.includes(
      normalizedEventType
    )
  ) {
    throw new AppError(
      `Desteklenmeyen eventType: ${normalizedEventType}`,
      400,
      "UNSUPPORTED_EVENT_TYPE",
      {
        allowedEventTypes:
          ALLOWED_EVENT_TYPES,
      }
    );
  }

  if (
    event.payload === null
    || typeof event.payload !== "object"
    || Array.isArray(event.payload)
  ) {
    throw new AppError(
      "payload bir JSON nesnesi olmalıdır.",
      400,
      "INVALID_EVENT_PAYLOAD"
    );
  }

  return {
    eventId:
      event.eventId.trim(),

    eventType:
      normalizedEventType,

    payload:
      event.payload,
  };
}


/**
 * Lokal uygulamadan gelen olayları
 * sync_events tablosuna kaydeder.
 *
 * Market bilgisi desktop uygulamadan alınmaz.
 * Kullanıcının users.market_id alanından bulunur.
 *
 * Aynı eventId ikinci kez gönderilirse
 * yeniden eklenmez.
 */
async function pushEvents({
  userId,
  deviceId,
  events,
}) {
  if (!userId || !deviceId) {
    throw new AppError(
      "Kullanıcı veya cihaz bilgisi eksik.",
      400,
      "SYNC_IDENTITY_MISSING"
    );
  }

  if (!Array.isArray(events)) {
    throw new AppError(
      "events alanı bir dizi olmalıdır.",
      400,
      "EVENTS_MUST_BE_ARRAY"
    );
  }

  if (events.length === 0) {
    throw new AppError(
      "En az bir senkronizasyon olayı gönderilmelidir.",
      400,
      "EVENTS_REQUIRED"
    );
  }

  if (events.length > 100) {
    throw new AppError(
      "Tek istekte en fazla 100 olay gönderilebilir.",
      400,
      "TOO_MANY_EVENTS"
    );
  }

  const validatedEvents =
    events.map(
      validateSyncEvent
    );

  return withTransaction(
    async (client) => {
      /*
       * Kullanıcı, market ve cihaz bilgisi
       * tek sorguda kontrol edilir.
       */
      const identityResult =
        await client.query(
          `
            SELECT
              d.id AS device_id,
              d.is_active AS device_is_active,

              u.id AS user_id,
              u.is_active AS user_is_active,
              u.active_device_id,
              u.market_id,

              m.id AS market_id,
              m.name AS market_name,
              m.code AS market_code,
              m.is_active AS market_is_active

            FROM devices d

            INNER JOIN users u
              ON u.id = d.user_id

            INNER JOIN markets m
              ON m.id = u.market_id

            WHERE
              d.id = $1
              AND d.user_id = $2

            LIMIT 1
            FOR UPDATE
          `,
          [
            deviceId,
            userId,
          ]
        );

      const identity =
        identityResult.rows[0];

      if (!identity) {
        throw new AppError(
          "Kullanıcı veya cihaz bulunamadı.",
          404,
          "SYNC_IDENTITY_NOT_FOUND"
        );
      }

      if (!identity.user_is_active) {
        throw new AppError(
          "Kullanıcı hesabı aktif değil.",
          401,
          "USER_INACTIVE"
        );
      }

      if (!identity.market_is_active) {
        throw new AppError(
          "Market hesabı aktif değil.",
          403,
          "MARKET_INACTIVE"
        );
      }

      if (
        !identity.device_is_active
        || identity.active_device_id
          !== identity.device_id
      ) {
        throw new AppError(
          "Bu cihaz artık aktif değil.",
          401,
          "DEVICE_INACTIVE"
        );
      }

      const marketId =
        identity.market_id;

      const results = [];

      for (
        const event
        of validatedEvents
      ) {
        const insertResult =
          await client.query(
            `
              INSERT INTO sync_events (
                event_id,
                market_id,
                user_id,
                device_id,
                event_type,
                payload,
                status,
                received_at
              )
              VALUES (
                $1,
                $2,
                $3,
                $4,
                $5,
                $6::JSONB,
                'RECEIVED',
                NOW()
              )
              ON CONFLICT (event_id)
              DO NOTHING
              RETURNING
                id,
                event_id,
                market_id,
                event_type,
                status,
                received_at
            `,
            [
              event.eventId,
              marketId,
              userId,
              deviceId,
              event.eventType,
              JSON.stringify(
                event.payload
              ),
            ]
          );

        /*
         * rowCount 1 ise yeni kayıt oluşturuldu.
         * rowCount 0 ise aynı eventId daha önce gelmiş.
         */
        if (
          insertResult.rowCount === 1
        ) {
          const savedEvent =
            insertResult.rows[0];

          results.push({
            eventId:
              savedEvent.event_id,

            eventType:
              savedEvent.event_type,

            status:
              savedEvent.status,

            receivedAt:
              savedEvent.received_at,

            duplicate:
              false,
          });

          continue;
        }

        /*
         * Duplicate kayıt bulunurken market kontrolü de yapılır.
         *
         * Normalde eventId global UUID olduğu için yeterlidir;
         * market filtresi ek güvenlik sağlar.
         */
        const existingResult =
          await client.query(
            `
              SELECT
                event_id,
                market_id,
                event_type,
                status,
                received_at,
                processed_at
              FROM sync_events
              WHERE
                event_id = $1
                AND market_id = $2
              LIMIT 1
            `,
            [
              event.eventId,
              marketId,
            ]
          );

        const existingEvent =
          existingResult.rows[0];

        if (!existingEvent) {
          /*
           * Aynı eventId başka bir markette bulunuyorsa
           * bu isteği kabul etmiyoruz.
           */
          throw new AppError(
            "Bu eventId başka bir market kaydıyla çakışıyor.",
            409,
            "EVENT_MARKET_CONFLICT"
          );
        }

        results.push({
          eventId:
            existingEvent.event_id,

          eventType:
            existingEvent.event_type,

          status:
            existingEvent.status,

          receivedAt:
            existingEvent.received_at,

          processedAt:
            existingEvent.processed_at,

          duplicate:
            true,
        });
      }

      /*
       * Cihazın son görülme zamanını günceller.
       */
      await client.query(
        `
          UPDATE devices
          SET
            last_seen_at = NOW(),
            updated_at = NOW()
          WHERE
            id = $1
            AND user_id = $2
        `,
        [
          deviceId,
          userId,
        ]
      );

      const acceptedCount =
        results.filter(
          (event) =>
            !event.duplicate
        ).length;

      const duplicateCount =
        results.filter(
          (event) =>
            event.duplicate
        ).length;

      return {
        market: {
          id:
            identity.market_id,

          name:
            identity.market_name,

          code:
            identity.market_code,
        },

        totalCount:
          results.length,

        acceptedCount,

        duplicateCount,

        events:
          results,
      };
    }
  );
}


module.exports = {
  pushEvents,
};