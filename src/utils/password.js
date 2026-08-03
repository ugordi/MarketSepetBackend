const bcrypt = require("bcrypt");
const config = require("../config");

/**
 * Düz metin şifreyi kontrol eder.
 */
function validatePlainPassword(password) {
  if (typeof password !== "string") {
    throw new TypeError("Şifre metin formatında olmalıdır.");
  }

  if (password.length < 2) {
    throw new Error("Şifre en az 3 karakter olmalıdır.");
  }

  if (password.length > 128) {
    throw new Error("Şifre en fazla 128 karakter olabilir.");
  }
}

/**
 * Düz metin şifreyi bcrypt ile hashler.
 *
 * Veritabanında yalnızca dönen hash saklanır.
 */
async function hashPassword(password) {
  validatePlainPassword(password);

  return bcrypt.hash(
    password,
    config.security.bcryptSaltRounds
  );
}

/**
 * Kullanıcının girdiği şifre ile veritabanındaki hash'i
 * güvenli biçimde karşılaştırır.
 */
async function comparePassword(
  plainPassword,
  passwordHash
) {
  if (
    typeof plainPassword !== "string" ||
    typeof passwordHash !== "string"
  ) {
    return false;
  }

  if (!plainPassword || !passwordHash) {
    return false;
  }

  try {
    return await bcrypt.compare(
      plainPassword,
      passwordHash
    );
  } catch (error) {
    console.error("Şifre karşılaştırma hatası:", {
      message: error.message,
    });

    return false;
  }
}


async function hashToken(token) {
  return bcrypt.hash(
    token,
    config.security.bcryptSaltRounds
  );
}

async function compareToken(token, tokenHash) {
  return bcrypt.compare(token, tokenHash);
}


module.exports = {
  hashPassword,
  comparePassword,
  hashToken,
  compareToken,
  validatePlainPassword,
};