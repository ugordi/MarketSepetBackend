const crypto = require("node:crypto");

const {
  query,
  withTransaction,
} = require("../../db/connection");

const {
  comparePassword,
  hashToken,
  compareToken,
} = require("../../utils/password");

const {
  createAccessToken,
  createRefreshToken,
  verifyRefreshToken,
  decodeToken,
} = require("../../utils/jwt");

const {
  AppError,
} = require("../../middleware/errorHandler");


/**
 * Kullanıcı adını standart hâle getirir.
 */
function normalizeUsername(username) {
  if (typeof username !== "string") {
    return "";
  }

  return username.trim().toLowerCase();
}


/**
 * Cihazdan gelen metin alanlarını temizler.
 */
function normalizeOptionalText(value, maxLength = 255) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  return normalized.slice(0, maxLength);
}


/**
 * Login verilerini kontrol eder.
 */
function validateLoginInput({
  username,
  password,
  deviceId,
}) {
  if (!username) {
    throw new AppError(
      "Kullanıcı adı zorunludur.",
      400,
      "USERNAME_REQUIRED"
    );
  }

  if (!password || typeof password !== "string") {
    throw new AppError(
      "Şifre zorunludur.",
      400,
      "PASSWORD_REQUIRED"
    );
  }

  if (!deviceId || typeof deviceId !== "string") {
    throw new AppError(
      "Cihaz kimliği zorunludur.",
      400,
      "DEVICE_ID_REQUIRED"
    );
  }

  if (deviceId.trim().length < 10) {
    throw new AppError(
      "Cihaz kimliği geçersiz.",
      400,
      "INVALID_DEVICE_ID"
    );
  }

  if (deviceId.trim().length > 255) {
    throw new AppError(
      "Cihaz kimliği çok uzun.",
      400,
      "INVALID_DEVICE_ID"
    );
  }
}


/**
 * Refresh token'ın bitiş tarihini token içinden çıkarır.
 */
function getTokenExpirationDate(token) {
  const decodedToken = decodeToken(token);

  if (
    !decodedToken ||
    typeof decodedToken.exp !== "number"
  ) {
    throw new Error(
      "Token bitiş tarihi belirlenemedi."
    );
  }

  return new Date(decodedToken.exp * 1000);
}


/**
 * API cevabında kullanıcı bilgisini düzenler.
 */
function mapUserResponse(user) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    isActive: user.is_active,
  };
}


/**
 * API cevabında cihaz bilgisini düzenler.
 */
function mapDeviceResponse(device) {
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


/**
 * Kullanıcı girişi.
 *
 * Tek kullanıcı - tek aktif cihaz mantığı burada uygulanır.
 */
async function login({
  username,
  password,
  deviceId,
  deviceName,
  platform = "WINDOWS",
  appVersion,
}) {
  const normalizedUsername =
    normalizeUsername(username);

  const normalizedDeviceId =
    typeof deviceId === "string"
      ? deviceId.trim()
      : "";

  validateLoginInput({
    username: normalizedUsername,
    password,
    deviceId: normalizedDeviceId,
  });

  const userResult = await query(
    `
      SELECT
        id,
        username,
        password_hash,
        role,
        is_active,
        active_device_id,
        created_at,
        updated_at
      FROM users
      WHERE LOWER(username) = LOWER($1)
      LIMIT 1
    `,
    [normalizedUsername]
  );

  const user = userResult.rows[0];

  /*
   * Kullanıcı bulunamasa da şifre yanlış olsa da aynı mesajı
   * döndürüyoruz. Böylece kullanıcı adı tahmini zorlaşır.
   */
  if (!user) {
    throw new AppError(
      "Kullanıcı adı veya şifre hatalı.",
      401,
      "INVALID_CREDENTIALS"
    );
  }

  if (!user.is_active) {
    throw new AppError(
      "Bu kullanıcı hesabı pasif durumdadır.",
      403,
      "USER_INACTIVE"
    );
  }

  const passwordIsValid = await comparePassword(
    password,
    user.password_hash
  );

  if (!passwordIsValid) {
    throw new AppError(
      "Kullanıcı adı veya şifre hatalı.",
      401,
      "INVALID_CREDENTIALS"
    );
  }

  return withTransaction(async (client) => {
    /*
     * Aynı kullanıcıya ait eski bütün aktif oturumları
     * iptal ediyoruz.
     */
    await client.query(
      `
        UPDATE sessions
        SET
          is_revoked = TRUE,
          revoked_at = NOW(),
          revoke_reason = 'NEW_DEVICE_LOGIN'
        WHERE
          user_id = $1
          AND is_revoked = FALSE
      `,
      [user.id]
    );

    /*
     * Kullanıcının eski cihazlarını pasif hâle getiriyoruz.
     */
    await client.query(
      `
        UPDATE devices
        SET
          is_active = FALSE,
          deactivated_at = NOW(),
          updated_at = NOW()
        WHERE
          user_id = $1
          AND is_active = TRUE
      `,
      [user.id]
    );

    /*
     * Aynı fiziksel cihaz daha önce başka kullanıcıyla
     * kayıtlıysa cihazı yeni kullanıcıya devrediyoruz.
     *
     * Önce bu cihazdaki eski session'ları kapatıyoruz.
     */
    const existingDeviceResult = await client.query(
      `
        SELECT
          id,
          user_id
        FROM devices
        WHERE device_identifier = $1
        LIMIT 1
        FOR UPDATE
      `,
      [normalizedDeviceId]
    );

    const existingDevice =
      existingDeviceResult.rows[0];

    let device;

    if (existingDevice) {
      await client.query(
        `
          UPDATE sessions
          SET
            is_revoked = TRUE,
            revoked_at = NOW(),
            revoke_reason = 'DEVICE_REASSIGNED'
          WHERE
            device_id = $1
            AND is_revoked = FALSE
        `,
        [existingDevice.id]
      );

      const updatedDeviceResult = await client.query(
        `
          UPDATE devices
          SET
            user_id = $1,
            device_name = $2,
            platform = $3,
            app_version = $4,
            is_active = TRUE,
            last_seen_at = NOW(),
            deactivated_at = NULL,
            updated_at = NOW()
          WHERE id = $5
          RETURNING
            id,
            user_id,
            device_identifier,
            device_name,
            platform,
            app_version,
            is_active,
            first_login_at,
            last_seen_at,
            created_at,
            updated_at
        `,
        [
          user.id,
          normalizeOptionalText(deviceName),
          normalizeOptionalText(platform, 50) || "WINDOWS",
          normalizeOptionalText(appVersion, 50),
          existingDevice.id,
        ]
      );

      device = updatedDeviceResult.rows[0];
    } else {
      const createdDeviceResult = await client.query(
        `
          INSERT INTO devices (
            user_id,
            device_identifier,
            device_name,
            platform,
            app_version,
            is_active,
            first_login_at,
            last_seen_at,
            created_at,
            updated_at
          )
          VALUES (
            $1,
            $2,
            $3,
            $4,
            $5,
            TRUE,
            NOW(),
            NOW(),
            NOW(),
            NOW()
          )
          RETURNING
            id,
            user_id,
            device_identifier,
            device_name,
            platform,
            app_version,
            is_active,
            first_login_at,
            last_seen_at,
            created_at,
            updated_at
        `,
        [
          user.id,
          normalizedDeviceId,
          normalizeOptionalText(deviceName),
          normalizeOptionalText(platform, 50) || "WINDOWS",
          normalizeOptionalText(appVersion, 50),
        ]
      );

      device = createdDeviceResult.rows[0];
    }

    /*
     * Session kimliğini önce uygulamada oluşturuyoruz.
     * Böylece refresh token içine sessionId koyabiliyoruz.
     */
    const sessionId = crypto.randomUUID();

    const tokenPayload = {
      userId: user.id,
      username: user.username,
      role: user.role,
      deviceId: device.id,
      sessionId,
    };

    const accessToken =
      createAccessToken(tokenPayload);

    const refreshToken =
      createRefreshToken(tokenPayload);

    const refreshTokenHash =
      await hashToken(refreshToken);

    const refreshTokenExpiresAt =
      getTokenExpirationDate(refreshToken);

    await client.query(
      `
        INSERT INTO sessions (
          id,
          user_id,
          device_id,
          refresh_token_hash,
          is_revoked,
          expires_at,
          last_used_at,
          created_at
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          FALSE,
          $5,
          NOW(),
          NOW()
        )
      `,
      [
        sessionId,
        user.id,
        device.id,
        refreshTokenHash,
        refreshTokenExpiresAt,
      ]
    );

    /*
     * Kullanıcının aktif cihazını güncelliyoruz.
     */
    await client.query(
      `
        UPDATE users
        SET
          active_device_id = $1,
          updated_at = NOW()
        WHERE id = $2
      `,
      [
        device.id,
        user.id,
      ]
    );

    return {
      accessToken,
      refreshToken,
      tokenType: "Bearer",

      user: mapUserResponse(user),
      device: mapDeviceResponse(device),
    };
  });
}


/**
 * Refresh token kullanarak yeni token çifti oluşturur.
 *
 * Refresh token rotation uygulanır:
 * Eski refresh token geçersiz hâle gelir,
 * yerine yenisi üretilir.
 */
async function refreshSession(refreshToken) {
  if (
    !refreshToken ||
    typeof refreshToken !== "string"
  ) {
    throw new AppError(
      "Refresh token zorunludur.",
      400,
      "REFRESH_TOKEN_REQUIRED"
    );
  }

  let payload;

  try {
    payload = verifyRefreshToken(refreshToken);
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new AppError(
        "Oturum süresi doldu. Lütfen tekrar giriş yapın.",
        401,
        "REFRESH_TOKEN_EXPIRED"
      );
    }

    throw new AppError(
      "Refresh token geçersiz.",
      401,
      "INVALID_REFRESH_TOKEN"
    );
  }

  return withTransaction(async (client) => {
    const sessionResult = await client.query(
      `
        SELECT
          s.id,
          s.user_id,
          s.device_id,
          s.refresh_token_hash,
          s.is_revoked,
          s.expires_at,
          u.username,
          u.role,
          u.is_active AS user_is_active,
          u.active_device_id,
          d.device_identifier,
          d.device_name,
          d.platform,
          d.app_version,
          d.is_active AS device_is_active,
          d.last_seen_at
        FROM sessions s
        INNER JOIN users u
          ON u.id = s.user_id
        INNER JOIN devices d
          ON d.id = s.device_id
        WHERE s.id = $1
        LIMIT 1
        FOR UPDATE
      `,
      [payload.sessionId]
    );

    const session = sessionResult.rows[0];

    if (!session) {
      throw new AppError(
        "Oturum bulunamadı.",
        401,
        "SESSION_NOT_FOUND"
      );
    }

    if (session.is_revoked) {
      throw new AppError(
        "Bu oturum iptal edilmiş.",
        401,
        "SESSION_REVOKED"
      );
    }

    if (!session.user_is_active) {
      throw new AppError(
        "Kullanıcı hesabı pasif durumda.",
        403,
        "USER_INACTIVE"
      );
    }

    if (!session.device_is_active) {
      throw new AppError(
        "Bu cihazın oturumu artık aktif değil.",
        401,
        "DEVICE_INACTIVE"
      );
    }

    if (
      session.active_device_id !==
      session.device_id
    ) {
      throw new AppError(
        "Bu kullanıcı başka bir cihazda oturum açmış.",
        401,
        "ANOTHER_DEVICE_ACTIVE"
      );
    }

    if (
      payload.userId !== session.user_id ||
      payload.deviceId !== session.device_id
    ) {
      throw new AppError(
        "Token oturum bilgileri uyuşmuyor.",
        401,
        "TOKEN_SESSION_MISMATCH"
      );
    }

    if (new Date(session.expires_at) <= new Date()) {
      throw new AppError(
        "Oturum süresi dolmuş.",
        401,
        "SESSION_EXPIRED"
      );
    }

    const refreshTokenIsValid =
      await compareToken(
        refreshToken,
        session.refresh_token_hash
      );

    if (!refreshTokenIsValid) {
      /*
       * Refresh token yeniden kullanım şüphesi.
       * Oturumu tamamen iptal ediyoruz.
       */
      await client.query(
        `
          UPDATE sessions
          SET
            is_revoked = TRUE,
            revoked_at = NOW(),
            revoke_reason = 'INVALID_REFRESH_TOKEN'
          WHERE id = $1
        `,
        [session.id]
      );

      throw new AppError(
        "Refresh token geçersiz.",
        401,
        "INVALID_REFRESH_TOKEN"
      );
    }

    const tokenPayload = {
      userId: session.user_id,
      username: session.username,
      role: session.role,
      deviceId: session.device_id,
      sessionId: session.id,
    };

    const newAccessToken =
      createAccessToken(tokenPayload);

    const newRefreshToken =
      createRefreshToken(tokenPayload);

    const newRefreshTokenHash =
      await hashToken(newRefreshToken);

    const newRefreshTokenExpiresAt =
      getTokenExpirationDate(newRefreshToken);

    await client.query(
      `
        UPDATE sessions
        SET
          refresh_token_hash = $1,
          expires_at = $2,
          last_used_at = NOW()
        WHERE id = $3
      `,
      [
        newRefreshTokenHash,
        newRefreshTokenExpiresAt,
        session.id,
      ]
    );

    await client.query(
      `
        UPDATE devices
        SET
          last_seen_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
      `,
      [session.device_id]
    );

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      tokenType: "Bearer",
    };
  });
}


/**
 * Kullanıcının mevcut oturumunu kapatır.
 */
async function logout({
  userId,
  deviceId,
  sessionId,
}) {
  if (!userId || !deviceId || !sessionId) {
    throw new AppError(
      "Oturum bilgileri eksik.",
      400,
      "SESSION_INFORMATION_MISSING"
    );
  }

  return withTransaction(async (client) => {
    const sessionResult = await client.query(
      `
        UPDATE sessions
        SET
          is_revoked = TRUE,
          revoked_at = NOW(),
          revoke_reason = 'USER_LOGOUT'
        WHERE
          id = $1
          AND user_id = $2
          AND device_id = $3
          AND is_revoked = FALSE
        RETURNING id
      `,
      [
        sessionId,
        userId,
        deviceId,
      ]
    );

    await client.query(
      `
        UPDATE devices
        SET
          is_active = FALSE,
          deactivated_at = NOW(),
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

    await client.query(
      `
        UPDATE users
        SET
          active_device_id = NULL,
          updated_at = NOW()
        WHERE
          id = $1
          AND active_device_id = $2
      `,
      [
        userId,
        deviceId,
      ]
    );

    return {
      loggedOut: true,
      sessionWasActive:
        sessionResult.rowCount > 0,
    };
  });
}


/**
 * Mevcut session bilgilerini döndürür.
 *
 * Access token doğrulanmış olsa bile DB üzerinde session
 * ve aktif cihaz kontrolü yapılır.
 */
async function getCurrentSession({
  userId,
  deviceId,
  sessionId,
}) {
  const result = await query(
    `
      SELECT
        u.id AS user_id,
        u.username,
        u.role,
        u.is_active AS user_is_active,
        u.active_device_id,

        d.id AS device_id,
        d.device_identifier,
        d.device_name,
        d.platform,
        d.app_version,
        d.is_active AS device_is_active,
        d.last_seen_at,

        s.id AS session_id,
        s.is_revoked,
        s.expires_at,
        s.last_used_at,
        s.created_at AS session_created_at
      FROM sessions s
      INNER JOIN users u
        ON u.id = s.user_id
      INNER JOIN devices d
        ON d.id = s.device_id
      WHERE
        s.id = $1
        AND s.user_id = $2
        AND s.device_id = $3
      LIMIT 1
    `,
    [
      sessionId,
      userId,
      deviceId,
    ]
  );

  const session = result.rows[0];

  if (!session) {
    throw new AppError(
      "Oturum bulunamadı.",
      401,
      "SESSION_NOT_FOUND"
    );
  }

  if (session.is_revoked) {
    throw new AppError(
      "Oturum iptal edilmiş.",
      401,
      "SESSION_REVOKED"
    );
  }

  if (!session.user_is_active) {
    throw new AppError(
      "Kullanıcı hesabı pasif durumda.",
      403,
      "USER_INACTIVE"
    );
  }

  if (!session.device_is_active) {
    throw new AppError(
      "Cihaz oturumu aktif değil.",
      401,
      "DEVICE_INACTIVE"
    );
  }

  if (session.active_device_id !== session.device_id) {
    throw new AppError(
      "Bu kullanıcı başka cihazda oturum açmış.",
      401,
      "ANOTHER_DEVICE_ACTIVE"
    );
  }

  if (new Date(session.expires_at) <= new Date()) {
    throw new AppError(
      "Oturum süresi dolmuş.",
      401,
      "SESSION_EXPIRED"
    );
  }

  await query(
    `
      UPDATE devices
      SET
        last_seen_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
    `,
    [session.device_id]
  );

  return {
    user: {
      id: session.user_id,
      username: session.username,
      role: session.role,
      isActive: session.user_is_active,
    },

    device: {
      id: session.device_id,
      deviceIdentifier:
        session.device_identifier,
      deviceName: session.device_name,
      platform: session.platform,
      appVersion: session.app_version,
      isActive: session.device_is_active,
      lastSeenAt: session.last_seen_at,
    },

    session: {
      id: session.session_id,
      expiresAt: session.expires_at,
      lastUsedAt: session.last_used_at,
      createdAt: session.session_created_at,
    },
  };
}


module.exports = {
  login,
  refreshSession,
  logout,
  getCurrentSession,
};