const jwt = require("jsonwebtoken");
const config = require("../config");

/**
 * Token oluşturulurken ihtiyaç duyduğumuz ortak alanları
 * doğrular ve düzenler.
 */
function normalizeTokenPayload(payload) {
  if (!payload || typeof payload !== "object") {
    throw new TypeError(
      "Token payload bir nesne olmalıdır."
    );
  }

  if (!payload.userId) {
    throw new Error(
      "Token oluşturmak için userId zorunludur."
    );
  }

  if (!payload.deviceId) {
    throw new Error(
      "Token oluşturmak için deviceId zorunludur."
    );
  }

  if (!payload.sessionId) {
    throw new Error(
      "Token oluşturmak için sessionId zorunludur."
    );
  }

  return {
    userId: String(payload.userId),
    username: payload.username
      ? String(payload.username)
      : null,
    role: payload.role
      ? String(payload.role)
      : null,
    deviceId: String(payload.deviceId),
    sessionId: String(payload.sessionId),
  };
}

/**
 * Kısa ömürlü access token oluşturur.
 */
function createAccessToken(payload) {
  const normalizedPayload =
    normalizeTokenPayload(payload);

  return jwt.sign(
    {
      ...normalizedPayload,
      tokenType: "access",
    },
    config.jwt.accessSecret,
    {
      algorithm: "HS256",
      expiresIn: config.jwt.accessExpiresIn,
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
      subject: normalizedPayload.userId,
    }
  );
}

/**
 * Uzun ömürlü refresh token oluşturur.
 *
 * Refresh token içine gereksiz kullanıcı bilgisi koymuyoruz.
 * Temel olarak kullanıcı, cihaz ve session kimliğini taşıyor.
 */
function createRefreshToken(payload) {
  const normalizedPayload =
    normalizeTokenPayload(payload);

  return jwt.sign(
    {
      userId: normalizedPayload.userId,
      deviceId: normalizedPayload.deviceId,
      sessionId: normalizedPayload.sessionId,
      tokenType: "refresh",
    },
    config.jwt.refreshSecret,
    {
      algorithm: "HS256",
      expiresIn: config.jwt.refreshExpiresIn,
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
      subject: normalizedPayload.userId,
    }
  );
}

/**
 * Access token'ı doğrular.
 */
function verifyAccessToken(token) {
  if (!token || typeof token !== "string") {
    throw new Error("Access token bulunamadı.");
  }

  const payload = jwt.verify(
    token,
    config.jwt.accessSecret,
    {
      algorithms: ["HS256"],
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    }
  );

  if (payload.tokenType !== "access") {
    throw new Error(
      "Gönderilen token bir access token değil."
    );
  }

  return payload;
}

/**
 * Refresh token'ı doğrular.
 */
function verifyRefreshToken(token) {
  if (!token || typeof token !== "string") {
    throw new Error("Refresh token bulunamadı.");
  }

  const payload = jwt.verify(
    token,
    config.jwt.refreshSecret,
    {
      algorithms: ["HS256"],
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    }
  );

  if (payload.tokenType !== "refresh") {
    throw new Error(
      "Gönderilen token bir refresh token değil."
    );
  }

  return payload;
}

/**
 * Token'ın kalan süresini hesaplamadan,
 * yalnızca içeriğini okumak için kullanılır.
 *
 * Bu fonksiyon token'ın geçerli olduğunu garanti etmez.
 * Yetkilendirme amacıyla kullanılmamalıdır.
 */
function decodeToken(token) {
  if (!token || typeof token !== "string") {
    return null;
  }

  return jwt.decode(token);
}

module.exports = {
  createAccessToken,
  createRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
};