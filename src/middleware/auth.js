const {
  verifyAccessToken,
} = require("../utils/jwt");

const {
  AppError,
} = require("./errorHandler");


/**
 * Authorization header içerisinden Bearer token'ı çıkarır.
 *
 * Beklenen format:
 * Authorization: Bearer eyJhbGciOi...
 */
function extractBearerToken(authorizationHeader) {
  if (
    !authorizationHeader ||
    typeof authorizationHeader !== "string"
  ) {
    throw new AppError(
      "Bu işlem için giriş yapmanız gerekiyor.",
      401,
      "AUTHORIZATION_REQUIRED"
    );
  }

  const parts = authorizationHeader
    .trim()
    .split(/\s+/);

  if (
    parts.length !== 2 ||
    parts[0].toLowerCase() !== "bearer"
  ) {
    throw new AppError(
      "Authorization başlığı geçersiz formatta.",
      401,
      "INVALID_AUTHORIZATION_HEADER"
    );
  }

  const token = parts[1];

  if (!token) {
    throw new AppError(
      "Access token bulunamadı.",
      401,
      "ACCESS_TOKEN_MISSING"
    );
  }

  return token;
}


/**
 * Korumalı endpoint'lerde access token kontrolü yapar.
 */
function auth(req, res, next) {
  try {
    const token = extractBearerToken(
      req.headers.authorization
    );

    /*
     * İmza, süre, issuer, audience ve tokenType
     * kontrolleri jwt.js içinde yapılır.
     */
    const payload = verifyAccessToken(token);

    if (!payload.userId) {
      throw new AppError(
        "Token içinde kullanıcı bilgisi bulunamadı.",
        401,
        "USER_ID_MISSING"
      );
    }

    if (!payload.deviceId) {
      throw new AppError(
        "Token içinde cihaz bilgisi bulunamadı.",
        401,
        "DEVICE_ID_MISSING"
      );
    }

    if (!payload.sessionId) {
      throw new AppError(
        "Token içinde oturum bilgisi bulunamadı.",
        401,
        "SESSION_ID_MISSING"
      );
    }

    req.user = {
      id: payload.userId,
      username: payload.username || null,
      role: payload.role || null,
      deviceId: payload.deviceId,
      sessionId: payload.sessionId,
    };

    req.accessToken = token;

    return next();
  } catch (error) {
    if (error instanceof AppError) {
      return next(error);
    }

    if (error.name === "TokenExpiredError") {
      return next(
        new AppError(
          "Oturum süresi doldu. Lütfen tekrar giriş yapın.",
          401,
          "ACCESS_TOKEN_EXPIRED"
        )
      );
    }

    if (error.name === "JsonWebTokenError") {
      return next(
        new AppError(
          "Access token geçersiz.",
          401,
          "INVALID_ACCESS_TOKEN"
        )
      );
    }

    if (error.name === "NotBeforeError") {
      return next(
        new AppError(
          "Access token henüz geçerli değil.",
          401,
          "ACCESS_TOKEN_NOT_ACTIVE"
        )
      );
    }

    return next(error);
  }
}


module.exports = auth;