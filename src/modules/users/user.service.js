const {
  query,
} = require("../../db/connection");

const {
  AppError,
} = require("../../middleware/errorHandler");


/**
 * Kullanıcıyı ID değerine göre bulur.
 */
async function findUserById(userId) {
  if (!userId) {
    throw new AppError(
      "Kullanıcı kimliği zorunludur.",
      400,
      "USER_ID_REQUIRED"
    );
  }

  const result = await query(
    `
      SELECT
        u.id,
        u.username,
        u.role,
        u.is_active,
        u.active_device_id,
        u.created_at,
        u.updated_at,

        d.device_identifier,
        d.device_name,
        d.platform,
        d.app_version,
        d.is_active AS device_is_active,
        d.last_seen_at
      FROM users u

      LEFT JOIN devices d
        ON d.id = u.active_device_id

      WHERE u.id = $1

      LIMIT 1
    `,
    [userId]
  );

  return result.rows[0] || null;
}


/**
 * Giriş yapan kullanıcının bilgilerini döndürür.
 */
async function getCurrentUser({
  userId,
  deviceId,
}) {
  const user = await findUserById(userId);

  if (!user) {
    throw new AppError(
      "Kullanıcı bulunamadı.",
      404,
      "USER_NOT_FOUND"
    );
  }

  if (!user.is_active) {
    throw new AppError(
      "Kullanıcı hesabı pasif durumda.",
      403,
      "USER_INACTIVE"
    );
  }

  /*
   * Kullanıcının aktif cihazı ile token içindeki cihaz
   * aynı mı kontrol edilir.
   */
  if (
    !user.active_device_id ||
    user.active_device_id !== deviceId
  ) {
    throw new AppError(
      "Bu kullanıcı başka bir cihazda oturum açmış.",
      401,
      "ANOTHER_DEVICE_ACTIVE"
    );
  }

  if (!user.device_is_active) {
    throw new AppError(
      "Bu cihaz artık aktif değil.",
      401,
      "DEVICE_INACTIVE"
    );
  }

  return {
    id: user.id,
    username: user.username,
    role: user.role,
    isActive: user.is_active,
    createdAt: user.created_at,
    updatedAt: user.updated_at,

    activeDevice: {
      id: user.active_device_id,
      deviceIdentifier: user.device_identifier,
      deviceName: user.device_name,
      platform: user.platform,
      appVersion: user.app_version,
      isActive: user.device_is_active,
      lastSeenAt: user.last_seen_at,
    },
  };
}


module.exports = {
  findUserById,
  getCurrentUser,
};