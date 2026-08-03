const readline = require(
  "node:readline/promises"
);

const {
  stdin,
  stdout,
} = require(
  "node:process"
);

const {
  query,
  closeDatabaseConnection,
} = require(
  "../src/db/connection"
);

const {
  hashPassword,
} = require(
  "../src/utils/password"
);


/**
 * Kullanıcı adını standart formata çevirir.
 */
function normalizeUsername(username) {
  return username
    .trim()
    .toLowerCase();
}


/**
 * Kullanıcı adını doğrular.
 */
function validateUsername(username) {
  if (!username) {
    throw new Error(
      "Kullanıcı adı boş olamaz."
    );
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

  const usernamePattern =
    /^[a-z0-9._-]+$/;

  if (
    !usernamePattern.test(
      username
    )
  ) {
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
    role.trim().toUpperCase()
    || "OWNER";

  const allowedRoles = [
    "OWNER",
    "ADMIN",
    "CASHIER",
  ];

  if (
    !allowedRoles.includes(
      normalizedRole
    )
  ) {
    throw new Error(
      "Geçersiz rol. Kullanılabilir roller: " +
      allowedRoles.join(", ")
    );
  }

  return normalizedRole;
}


/**
 * Aktif marketleri getirir.
 */
async function getActiveMarkets() {
  const result = await query(
    `
      SELECT
        id,
        name,
        code,
        is_active
      FROM markets
      WHERE is_active = TRUE
      ORDER BY name ASC
    `
  );

  return result.rows;
}


/**
 * Market seçimini kontrol eder.
 */
function parseMarketSelection(
  selection,
  marketCount
) {
  const normalizedSelection =
    selection.trim();

  if (!normalizedSelection) {
    throw new Error(
      "Market seçimi boş olamaz."
    );
  }

  const selectedIndex =
    Number(normalizedSelection);

  if (
    !Number.isInteger(
      selectedIndex
    )
  ) {
    throw new Error(
      "Market seçimi sayı olmalıdır."
    );
  }

  if (
    selectedIndex < 1
    || selectedIndex > marketCount
  ) {
    throw new Error(
      "Geçersiz market seçimi."
    );
  }

  return selectedIndex - 1;
}


/**
 * Marketleri terminalde listeler.
 */
function printMarketList(
  markets
) {
  console.log(
    "\nAktif marketler:\n"
  );

  markets.forEach(
    (market, index) => {
      console.log(
        `${index + 1}. ${market.name} (${market.code})`
      );
    }
  );

  console.log("");
}


/**
 * Kullanıcı oluşturur.
 */
async function createUser() {
  const readlineInterface =
    readline.createInterface({
      input: stdin,
      output: stdout,
    });

  try {
    console.log(
      "\nMarket POS kullanıcı oluşturma\n"
    );

    // =====================================================
    // MARKET SEÇİMİ
    // =====================================================

    const markets =
      await getActiveMarkets();

    if (markets.length === 0) {
      throw new Error(
        "Aktif market bulunamadı. " +
        "Önce npm run create-market komutuyla market oluşturun."
      );
    }

    printMarketList(
      markets
    );

    const marketSelectionInput =
      await readlineInterface.question(
        "Market seçimi: "
      );

    const selectedMarketIndex =
      parseMarketSelection(
        marketSelectionInput,
        markets.length
      );

    const selectedMarket =
      markets[
        selectedMarketIndex
      ];

    // =====================================================
    // KULLANICI BİLGİLERİ
    // =====================================================

    const usernameInput =
      await readlineInterface.question(
        "Kullanıcı adı: "
      );

    const username =
      normalizeUsername(
        usernameInput
      );

    validateUsername(
      username
    );

    const roleInput =
      await readlineInterface.question(
        "Rol [OWNER/ADMIN/CASHIER] " +
        "(varsayılan OWNER): "
      );

    const role =
      normalizeRole(
        roleInput
      );

    const password =
      await readlineInterface.question(
        "Şifre: "
      );

    const passwordRepeat =
      await readlineInterface.question(
        "Şifre tekrar: "
      );

    if (
      password !== passwordRepeat
    ) {
      throw new Error(
        "Girilen şifreler eşleşmiyor."
      );
    }

    // =====================================================
    // KULLANICI ADI KONTROLÜ
    // Kullanıcı adı sistem genelinde benzersizdir.
    // =====================================================

    const existingUserResult =
      await query(
        `
          SELECT
            id
          FROM users
          WHERE LOWER(username) = LOWER($1)
          LIMIT 1
        `,
        [
          username,
        ]
      );

    if (
      existingUserResult.rowCount > 0
    ) {
      throw new Error(
        `"${username}" kullanıcı adı zaten kayıtlı.`
      );
    }

    // =====================================================
    // KULLANICI OLUŞTURMA
    // =====================================================

    const passwordHash =
      await hashPassword(
        password
      );

    const result =
      await query(
        `
          INSERT INTO users (
            market_id,
            username,
            password_hash,
            role,
            is_active,
            created_at,
            updated_at
          )
          VALUES (
            $1,
            $2,
            $3,
            $4,
            TRUE,
            NOW(),
            NOW()
          )
          RETURNING
            id,
            market_id,
            username,
            role,
            is_active,
            created_at
        `,
        [
          selectedMarket.id,
          username,
          passwordHash,
          role,
        ]
      );

    const createdUser =
      result.rows[0];

    console.log(
      "\n✅ Kullanıcı başarıyla oluşturuldu:"
    );

    console.log({
      id: createdUser.id,
      marketId:
        createdUser.market_id,
      marketName:
        selectedMarket.name,
      marketCode:
        selectedMarket.code,
      username:
        createdUser.username,
      role:
        createdUser.role,
      isActive:
        createdUser.is_active,
      createdAt:
        createdUser.created_at,
    });

  } finally {
    readlineInterface.close();
  }
}


/**
 * Script başlangıcı.
 */
async function main() {
  try {
    await createUser();

  } catch (error) {
    console.error(
      "\n❌ Kullanıcı oluşturulamadı:",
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