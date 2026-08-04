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


const ALLOWED_ROLES = [
  "OWNER",
  "ADMIN",
  "CASHIER",
];


/**
 * Kullanıcı adını standart forma çevirir.
 */
function normalizeUsername(value) {
  return String(
    value || ""
  )
    .trim()
    .toLowerCase();
}


/**
 * Kullanıcı adını doğrular.
 */
function validateUsername(username) {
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

  if (
    !/^[a-z0-9._-]+$/.test(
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
 * Rolü doğrular.
 */
function normalizeRole(value) {
  const role = String(
    value || "OWNER"
  )
    .trim()
    .toUpperCase();

  if (!ALLOWED_ROLES.includes(role)) {
    throw new Error(
      "Geçersiz rol. Kullanılabilir roller: " +
      ALLOWED_ROLES.join(", ")
    );
  }

  return role;
}


/**
 * Şifreyi doğrular.
 */
function validatePassword(password) {
  if (typeof password !== "string") {
    throw new Error(
      "Şifre geçersiz."
    );
  }

  if (password.length < 3) {
    throw new Error(
      "Şifre en az 6 karakter olmalıdır."
    );
  }

  if (password.length > 128) {
    throw new Error(
      "Şifre en fazla 128 karakter olabilir."
    );
  }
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
        code
      FROM markets
      WHERE is_active = TRUE
      ORDER BY name ASC
    `
  );

  return result.rows;
}


/**
 * Marketleri terminalde gösterir.
 */
function printMarkets(markets) {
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
 * Market seçimini doğrular.
 */
function getSelectedMarket(
  markets,
  selection
) {
  const selectedNumber = Number(
    String(selection || "").trim()
  );

  if (
    !Number.isInteger(selectedNumber)
    || selectedNumber < 1
    || selectedNumber > markets.length
  ) {
    throw new Error(
      "Geçerli bir market seçmelisiniz."
    );
  }

  return markets[
    selectedNumber - 1
  ];
}


/**
 * Kullanıcı adının daha önce kullanılıp
 * kullanılmadığını kontrol eder.
 */
async function ensureUsernameAvailable(
  username
) {
  const result = await query(
    `
      SELECT id
      FROM users
      WHERE LOWER(username) = LOWER($1)
      LIMIT 1
    `,
    [
      username,
    ]
  );

  if (result.rowCount > 0) {
    throw new Error(
      `"${username}" kullanıcı adı zaten kayıtlı.`
    );
  }
}


/**
 * Seçilen marketin hâlâ aktif olduğunu kontrol eder.
 */
async function ensureMarketIsActive(
  marketId
) {
  const result = await query(
    `
      SELECT
        id,
        name,
        code
      FROM markets
      WHERE
        id = $1
        AND is_active = TRUE
      LIMIT 1
    `,
    [
      marketId,
    ]
  );

  const market = result.rows[0];

  if (!market) {
    throw new Error(
      "Seçilen market bulunamadı veya pasif durumda."
    );
  }

  return market;
}


/**
 * Kullanıcı oluşturur.
 */
async function insertUser({
  marketId,
  username,
  passwordHash,
  role,
}) {
  const result = await query(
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
      marketId,
      username,
      passwordHash,
      role,
    ]
  );

  return result.rows[0];
}


/**
 * Terminal üzerinden kullanıcı oluşturma akışı.
 */
async function createUser() {
  const terminal =
    readline.createInterface({
      input: stdin,
      output: stdout,
    });

  try {
    console.log(
      "\nuGoPOS kullanıcı oluşturma\n"
    );

    const markets =
      await getActiveMarkets();

    if (markets.length === 0) {
      throw new Error(
        "Aktif market bulunamadı. " +
        "Önce npm run create-market komutunu çalıştırın."
      );
    }

    printMarkets(
      markets
    );

    const marketSelection =
      await terminal.question(
        "Market seçimi: "
      );

    const selectedMarket =
      getSelectedMarket(
        markets,
        marketSelection
      );

    const usernameInput =
      await terminal.question(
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
      await terminal.question(
        "Rol [OWNER/ADMIN/CASHIER] " +
        "(varsayılan OWNER): "
      );

    const role =
      normalizeRole(
        roleInput
      );

    const password =
      await terminal.question(
        "Şifre: "
      );

    const passwordRepeat =
      await terminal.question(
        "Şifre tekrar: "
      );

    validatePassword(
      password
    );

    if (password !== passwordRepeat) {
      throw new Error(
        "Girilen şifreler eşleşmiyor."
      );
    }

    await ensureUsernameAvailable(
      username
    );

    const activeMarket =
      await ensureMarketIsActive(
        selectedMarket.id
      );

    const passwordHash =
      await hashPassword(
        password
      );

    const createdUser =
      await insertUser({
        marketId:
          activeMarket.id,

        username,

        passwordHash,

        role,
      });

    console.log(
      "\n✅ Kullanıcı başarıyla oluşturuldu.\n"
    );

    console.log({
      id:
        createdUser.id,

      marketId:
        createdUser.market_id,

      marketName:
        activeMarket.name,

      marketCode:
        activeMarket.code,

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
    terminal.close();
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

    } catch (error) {
      console.error(
        "PostgreSQL bağlantısı kapatılamadı:",
        error.message
      );

      process.exitCode = 1;
    }
  }
}


main();