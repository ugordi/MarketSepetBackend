const readline = require("node:readline/promises");
const { stdin, stdout } = require("node:process");

const {
  query,
  closeDatabaseConnection,
} = require("../src/db/connection");

const {
  hashPassword,
} = require("../src/utils/password");

/**
 * Kullanıcı adını standart formata çevirir.
 */
function normalizeUsername(username) {
  return username.trim().toLowerCase();
}

/**
 * Kullanıcı adını doğrular.
 */
function validateUsername(username) {
  if (!username) {
    throw new Error("Kullanıcı adı boş olamaz.");
  }

  if (username.length < 3) {
    throw new Error(
      "Kullanıcı adı en az 3 karakter olmalıdır."
    );
  }

  if (username.length > 50) {
    throw new Error(
      "Kullanıcı adı en fazla 50 karakter olabilir."
    );
  }

  const usernamePattern = /^[a-z0-9._-]+$/;

  if (!usernamePattern.test(username)) {
    throw new Error(
      "Kullanıcı adı yalnızca küçük harf, rakam, " +
      "nokta, alt çizgi ve tire içerebilir."
    );
  }
}

/**
 * Rolü kontrol eder.
 */
function normalizeRole(role) {
  const normalizedRole =
    role.trim().toUpperCase() || "OWNER";

  const allowedRoles = [
    "OWNER",
    "ADMIN",
    "CASHIER",
  ];

  if (!allowedRoles.includes(normalizedRole)) {
    throw new Error(
      `Geçersiz rol. Kullanılabilir roller: ` +
      allowedRoles.join(", ")
    );
  }

  return normalizedRole;
}

async function createUser() {
  const readlineInterface =
    readline.createInterface({
      input: stdin,
      output: stdout,
    });

  try {
    console.log("\nMarket POS kullanıcı oluşturma\n");

    const usernameInput =
      await readlineInterface.question(
        "Kullanıcı adı: "
      );

    const username =
      normalizeUsername(usernameInput);

    validateUsername(username);

    const roleInput =
      await readlineInterface.question(
        "Rol [OWNER/ADMIN/CASHIER] (varsayılan OWNER): "
      );

    const role = normalizeRole(roleInput);

    const password =
      await readlineInterface.question(
        "Şifre: "
      );

    const passwordRepeat =
      await readlineInterface.question(
        "Şifre tekrar: "
      );

    if (password !== passwordRepeat) {
      throw new Error("Girilen şifreler eşleşmiyor.");
    }

    const existingUserResult = await query(
      `
        SELECT id
        FROM users
        WHERE LOWER(username) = LOWER($1)
        LIMIT 1
      `,
      [username]
    );

    if (existingUserResult.rowCount > 0) {
      throw new Error(
        `"${username}" kullanıcı adı zaten kayıtlı.`
      );
    }

    const passwordHash =
      await hashPassword(password);

    const result = await query(
      `
        INSERT INTO users (
          username,
          password_hash,
          role,
          is_active,
          created_at,
          updated_at
        )
        VALUES ($1, $2, $3, TRUE, NOW(), NOW())
        RETURNING
          id,
          username,
          role,
          is_active,
          created_at
      `,
      [
        username,
        passwordHash,
        role,
      ]
    );

    const createdUser = result.rows[0];

    console.log("\nKullanıcı başarıyla oluşturuldu:");

    console.log({
      id: createdUser.id,
      username: createdUser.username,
      role: createdUser.role,
      isActive: createdUser.is_active,
      createdAt: createdUser.created_at,
    });
  } finally {
    readlineInterface.close();
  }
}

async function main() {
  try {
    await createUser();
  } catch (error) {
    console.error(
      "\nKullanıcı oluşturulamadı:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    try {
      await closeDatabaseConnection();
    } catch (closeError) {
      console.error(
        "PostgreSQL bağlantısı kapatılamadı:",
        closeError.message
      );

      process.exitCode = 1;
    }
  }
}

main();