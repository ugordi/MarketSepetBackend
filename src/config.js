const path = require("node:path");
const dotenv = require("dotenv");

dotenv.config({
  path: path.resolve(process.cwd(), ".env"),
});

/**
 * Zorunlu ortam değişkenini okur.
 * Değer yoksa uygulamanın başlamasını engeller.
 */
function getRequiredEnv(name) {
  const value = process.env[name];

  if (!value || !value.trim()) {
    throw new Error(`Eksik ortam değişkeni: ${name}`);
  }

  return value.trim();
}

/**
 * Sayısal ortam değişkenini güvenli biçimde okur.
 */
function getNumberEnv(name, defaultValue) {
  const rawValue = process.env[name];

  if (!rawValue) {
    return defaultValue;
  }

  const parsedValue = Number(rawValue);

  if (!Number.isInteger(parsedValue) || parsedValue <= 0) {
    throw new Error(
      `${name} pozitif bir tam sayı olmalıdır. Gelen değer: ${rawValue}`
    );
  }

  return parsedValue;
}

const nodeEnv = process.env.NODE_ENV?.trim() || "development";

const allowedNodeEnvironments = [
  "development",
  "test",
  "production",
];

if (!allowedNodeEnvironments.includes(nodeEnv)) {
  throw new Error(
    `Geçersiz NODE_ENV değeri: ${nodeEnv}. ` +
    `İzin verilen değerler: ${allowedNodeEnvironments.join(", ")}`
  );
}

const config = {
  nodeEnv,

  isDevelopment: nodeEnv === "development",
  isTest: nodeEnv === "test",
  isProduction: nodeEnv === "production",

  port: getNumberEnv("PORT", 5000),

  database: {
    host: getRequiredEnv("DB_HOST"),
    port: getNumberEnv("DB_PORT", 5432),
    name: getRequiredEnv("DB_NAME"),
    user: getRequiredEnv("DB_USER"),
    password: getRequiredEnv("DB_PASSWORD"),

    /**
     * Lokal geliştirmede false.
     * Canlı sunucuda gerekirse true yapacağız.
     */
    ssl: process.env.DB_SSL === "true",

    poolMax: getNumberEnv("DB_POOL_MAX", 10),
  },

  jwt: {
    accessSecret: getRequiredEnv("JWT_ACCESS_SECRET"),
    refreshSecret: getRequiredEnv("JWT_REFRESH_SECRET"),

    /**
     * .env içinde belirtilmezse varsayılan süreler kullanılır.
     */
    accessExpiresIn:
      process.env.JWT_ACCESS_EXPIRES_IN?.trim() || "15m",

    refreshExpiresIn:
      process.env.JWT_REFRESH_EXPIRES_IN?.trim() || "30d",

    issuer:
      process.env.JWT_ISSUER?.trim() || "market-pos-backend",

    audience:
      process.env.JWT_AUDIENCE?.trim() || "market-pos-desktop",
  },

  security: {
    bcryptSaltRounds: getNumberEnv(
      "BCRYPT_SALT_ROUNDS",
      12
    ),
  },
};

/**
 * Access ve refresh secret'ın aynı olması güvenli değildir.
 */
if (
  config.jwt.accessSecret === config.jwt.refreshSecret
) {
  throw new Error(
    "JWT_ACCESS_SECRET ve JWT_REFRESH_SECRET farklı olmalıdır."
  );
}

/**
 * Çok kısa JWT anahtarlarını kabul etmiyoruz.
 */
if (config.jwt.accessSecret.length < 64) {
  throw new Error(
    "JWT_ACCESS_SECRET en az 64 karakter olmalıdır."
  );
}

if (config.jwt.refreshSecret.length < 64) {
  throw new Error(
    "JWT_REFRESH_SECRET en az 64 karakter olmalıdır."
  );
}

module.exports = config;