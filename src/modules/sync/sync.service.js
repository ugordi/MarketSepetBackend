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
 * Senkronizasyon olayını kontrol eder.
 */
function validateSyncEvent(event) {
  if (
    !event
    || typeof event !== "object"
    || Array.isArray(event)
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

  const eventType = String(
    event.eventType || ""
  )
    .trim()
    .toUpperCase();

  if (!eventType) {
    throw new AppError(
      "eventType zorunludur.",
      400,
      "EVENT_TYPE_REQUIRED"
    );
  }

  if (
    !ALLOWED_EVENT_TYPES.includes(
      eventType
    )
  ) {
    throw new AppError(
      `Desteklenmeyen eventType: ${eventType}`,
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

    eventType,

    payload:
      event.payload,
  };
}


/**
 * Ürün oluşturma ve güncelleme payloadını kontrol eder.
 *
 * Desktop payload alanları camelCase veya snake_case
 * gönderirse ikisini de destekler.
 */
function normalizeProductPayload(payload) {
  const id = String(
    payload.id
    || payload.productId
    || payload.product_id
    || ""
  ).trim();

  const barcode = String(
    payload.barcode || ""
  ).trim();

  const name = String(
    payload.name
    || payload.productName
    || payload.product_name
    || ""
  ).trim();

  const salePriceKurus = Number(
    payload.salePriceKurus
    ?? payload.sale_price_kurus
  );

  const purchasePriceKurus = Number(
    payload.purchasePriceKurus
    ?? payload.purchase_price_kurus
    ?? 0
  );

  const unit = String(
    payload.unit || "ADET"
  )
    .trim()
    .toUpperCase();

  const isActive =
    payload.isActive
    ?? payload.is_active
    ?? true;

  if (!isValidUuid(id)) {
    throw new AppError(
      "Ürün kimliği geçersiz.",
      400,
      "INVALID_PRODUCT_ID"
    );
  }

  if (!barcode) {
    throw new AppError(
      "Ürün barkodu zorunludur.",
      400,
      "PRODUCT_BARCODE_REQUIRED"
    );
  }

  if (barcode.length > 100) {
    throw new AppError(
      "Ürün barkodu en fazla 100 karakter olabilir.",
      400,
      "PRODUCT_BARCODE_TOO_LONG"
    );
  }

  if (!name) {
    throw new AppError(
      "Ürün adı zorunludur.",
      400,
      "PRODUCT_NAME_REQUIRED"
    );
  }

  if (name.length > 255) {
    throw new AppError(
      "Ürün adı en fazla 255 karakter olabilir.",
      400,
      "PRODUCT_NAME_TOO_LONG"
    );
  }

  if (
    !Number.isInteger(salePriceKurus)
    || salePriceKurus < 0
  ) {
    throw new AppError(
      "Satış fiyatı geçersiz.",
      400,
      "INVALID_SALE_PRICE"
    );
  }

  if (
    !Number.isInteger(purchasePriceKurus)
    || purchasePriceKurus < 0
  ) {
    throw new AppError(
      "Alış fiyatı geçersiz.",
      400,
      "INVALID_PURCHASE_PRICE"
    );
  }

  return {
    id,
    barcode,
    name,
    salePriceKurus,
    purchasePriceKurus,
    unit: unit || "ADET",
    isActive: Boolean(isActive),
  };
}


/**
 * Ürün silme payloadını kontrol eder.
 */
function normalizeProductDeletePayload(
  payload
) {
  const id = String(
    payload.id
    || payload.productId
    || payload.product_id
    || ""
  ).trim();

  const barcode = String(
    payload.barcode || ""
  ).trim();

  if (
    !isValidUuid(id)
    && !barcode
  ) {
    throw new AppError(
      "Silinecek ürünün id veya barkod bilgisi gönderilmelidir.",
      400,
      "PRODUCT_ID_OR_BARCODE_REQUIRED"
    );
  }

  return {
    id:
      isValidUuid(id)
        ? id
        : null,

    barcode:
      barcode || null,
  };
}


/**
 * Ürün oluşturma veya güncelleme eventini işler.
 *
 * Aynı barkod farklı marketlerde ayrı ürün olabilir.
 */
async function saveProduct(
  client,
  marketId,
  payload
) {
  const product =
    normalizeProductPayload(
      payload
    );

  await client.query(
    `
      INSERT INTO products (
        id,
        market_id,
        barcode,
        name,
        sale_price_kurus,
        purchase_price_kurus,
        unit,
        is_active,
        created_at,
        updated_at
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        $7,
        $8,
        NOW(),
        NOW()
      )
      ON CONFLICT (
        market_id,
        barcode
      )
      DO UPDATE SET
        name =
          EXCLUDED.name,

        sale_price_kurus =
          EXCLUDED.sale_price_kurus,

        purchase_price_kurus =
          EXCLUDED.purchase_price_kurus,

        unit =
          EXCLUDED.unit,

        is_active =
          EXCLUDED.is_active,

        updated_at =
          NOW()
    `,
    [
      product.id,
      marketId,
      product.barcode,
      product.name,
      product.salePriceKurus,
      product.purchasePriceKurus,
      product.unit,
      product.isActive,
    ]
  );
}


/**
 * Ürünü yalnızca ilgili markette pasif yapar.
 */
async function deleteProduct(
  client,
  marketId,
  payload
) {
  const product =
    normalizeProductDeletePayload(
      payload
    );

  const result =
    await client.query(
      `
        UPDATE products
        SET
          is_active = FALSE,
          updated_at = NOW()
        WHERE
          market_id = $1
          AND (
            ($2::UUID IS NOT NULL AND id = $2)
            OR
            ($3::VARCHAR IS NOT NULL AND barcode = $3)
          )
      `,
      [
        marketId,
        product.id,
        product.barcode,
      ]
    );

  if (result.rowCount === 0) {
    throw new AppError(
      "Silinecek ürün bu markette bulunamadı.",
      404,
      "PRODUCT_NOT_FOUND"
    );
  }
}


/**
 * Event tipine göre ilgili tabloyu günceller.
 */
async function processEvent(
  client,
  marketId,
  event
) {
  if (
    event.eventType === "PRODUCT_CREATED"
    || event.eventType === "PRODUCT_UPDATED"
  ) {
    await saveProduct(
      client,
      marketId,
      event.payload
    );

    return;
  }

  if (
    event.eventType === "PRODUCT_DELETED"
  ) {
    await deleteProduct(
      client,
      marketId,
      event.payload
    );
  }

  /*
   * SALE_CREATED, SALE_CANCELLED ve
   * STOCK_MOVEMENT_CREATED şimdilik yalnızca
   * sync_events tablosunda saklanır.
   */
}


/**
 * Lokal uygulamadan gelen olayları senkronize eder.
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
       * Kullanıcı, market ve cihaz kontrolü.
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
        /*
         * Önce event kaydı eklenir.
         */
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
         * Duplicate event ise tekrar işlenmez.
         */
        if (
          insertResult.rowCount === 0
        ) {
          const existingResult =
            await client.query(
              `
                SELECT
                  event_id,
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

          continue;
        }

        /*
         * Yeni event ilgili tabloya işlenir.
         */
        await processEvent(
          client,
          marketId,
          event
        );

        /*
         * Event başarıyla işlendi olarak güncellenir.
         */
        await client.query(
          `
            UPDATE sync_events
            SET
              status = 'PROCESSED',
              processed_at = NOW(),
              error_message = NULL
            WHERE
              event_id = $1
              AND market_id = $2
          `,
          [
            event.eventId,
            marketId,
          ]
        );

        const savedEvent =
          insertResult.rows[0];

        results.push({
          eventId:
            savedEvent.event_id,

          eventType:
            savedEvent.event_type,

          status:
            "PROCESSED",

          receivedAt:
            savedEvent.received_at,

          processedAt:
            new Date(),

          duplicate:
            false,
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