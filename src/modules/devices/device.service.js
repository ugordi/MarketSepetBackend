const {
  query,
} = require("../../db/connection");

const {
  AppError,
} = require("../../middleware/errorHandler");


/**
 * Aktif cihazı ID ve kullanıcıya göre bulur.
 */
async function findActiveDevice({
  userId,
  deviceId,
}) {
  if (!userId || !deviceId) {
    throw new AppError(
      "Kullanıcı veya cihaz bilgisi eksik.",
      400,
      "DEVICE_INFORMATION_MISSING"
    );
  }

  const result = await query(
    `
      SELECT
        d.id,
        d.user_id,
        d.device_identifier,
        d.device_name,
        d.platform,
        d.app_version,
        d.is_active,
        d.first_login_at,
        d.last_seen_at,
        d.deactivated_at,
        d.created_at,
        d.updated_at
      FROM devices d
      INNER JOIN users u
        ON u.id = d.user_id
      WHERE
        d.id = $1
        AND d.user_id = $2
        AND u.active_device_id = d.id
      LIMIT 1
    `,
    [
      deviceId,
      userId,
    ]
  );

  return result.rows[0] || null;
}


/**
 * Giriş yapan kullanıcının aktif cihaz bilgisini döndürür.
 */
async function getCurrentDevice({
  userId,
  deviceId,
}) {
  const device = await findActiveDevice({
    userId,
    deviceId,
  });

  if (!device) {
    throw new AppError(
      "Aktif cihaz bulunamadı.",
      404,
      "DEVICE_NOT_FOUND"
    );
  }

  if (!device.is_active) {
    throw new AppError(
      "Bu cihaz artık aktif değil.",
      401,
      "DEVICE_INACTIVE"
    );
  }

  return {
    id: device.id,
    userId: device.user_id,
    deviceIdentifier: device.device_identifier,
    deviceName: device.device_name,
    platform: device.platform,
    appVersion: device.app_version,
    isActive: device.is_active,
    firstLoginAt: device.first_login_at,
    lastSeenAt: device.last_seen_at,
    createdAt: device.created_at,
    updatedAt: device.updated_at,
  };
}


/**
 * Uygulamanın hâlâ açık ve bağlantıda olduğunu bildirir.
 *
 * last_seen_at ve gerekirse uygulama sürümünü günceller.
 */
async function heartbeat({
  userId,
  deviceId,
  appVersion,
}) {
  if (!userId || !deviceId) {
    throw new AppError(
      "Kullanıcı veya cihaz bilgisi eksik.",
      400,
      "DEVICE_INFORMATION_MISSING"
    );
  }

  const normalizedAppVersion =
    typeof appVersion === "string" && appVersion.trim()
      ? appVersion.trim().slice(0, 50)
      : null;

  const result = await query(
    `
      UPDATE devices
      SET
        last_seen_at = NOW(),
        app_version = COALESCE($1, app_version),
        updated_at = NOW()
      WHERE
        id = $2
        AND user_id = $3
        AND is_active = TRUE
      RETURNING
        id,
        device_identifier,
        device_name,
        platform,
        app_version,
        is_active,
        last_seen_at
    `,
    [
      normalizedAppVersion,
      deviceId,
      userId,
    ]
  );

  const device = result.rows[0];

  if (!device) {
    throw new AppError(
      "Bu cihaz aktif değil veya başka bir cihaz yetkilendirildi.",
      401,
      "DEVICE_INACTIVE"
    );
  }

  return {
    id: device.id,
    deviceIdentifier: device.device_identifier,
    deviceName: device.device_name,
    platform: device.platform,
    appVersion: device.app_version,
    isActive: device.is_active,
    lastSeenAt: device.last_seen_at,
  };
}


module.exports = {
  findActiveDevice,
  getCurrentDevice,
  heartbeat,
};