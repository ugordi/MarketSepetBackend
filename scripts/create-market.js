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


/**
 * Market adını kontrol eder.
 */
function normalizeMarketName(value) {
  const name = String(
    value || ""
  ).trim();

  if (name.length < 2) {
    throw new Error(
      "Market adı en az 2 karakter olmalıdır."
    );
  }

  if (name.length > 255) {
    throw new Error(
      "Market adı en fazla 255 karakter olabilir."
    );
  }

  return name;
}


/**
 * Market kodunu standart formata çevirir.
 *
 * Örnek:
 * Uğur Market → UGUR_MARKET
 */
function normalizeMarketCode(value) {
  const code = String(
    value || ""
  )
    .trim()
    .toLocaleUpperCase("tr-TR")
    .replaceAll("İ", "I")
    .replaceAll("Ş", "S")
    .replaceAll("Ğ", "G")
    .replaceAll("Ü", "U")
    .replaceAll("Ö", "O")
    .replaceAll("Ç", "C")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (code.length < 2) {
    throw new Error(
      "Market kodu en az 2 karakter olmalıdır."
    );
  }

  if (code.length > 50) {
    throw new Error(
      "Market kodu en fazla 50 karakter olabilir."
    );
  }

  return code;
}


/**
 * Yeni market oluşturur.
 */
async function createMarket() {
  const terminal =
    readline.createInterface({
      input: stdin,
      output: stdout,
    });

  try {
    console.log(
      "\nYeni market oluşturma\n"
    );

    const nameInput =
      await terminal.question(
        "Market adı: "
      );

    const name =
      normalizeMarketName(
        nameInput
      );

    const suggestedCode =
      normalizeMarketCode(
        name
      );

    const codeInput =
      await terminal.question(
        `Market kodu [${suggestedCode}]: `
      );

    const code =
      normalizeMarketCode(
        codeInput || suggestedCode
      );

    const existingResult =
      await query(
        `
          SELECT
            id,
            name
          FROM markets
          WHERE LOWER(code) = LOWER($1)
          LIMIT 1
        `,
        [
          code,
        ]
      );

    if (
      existingResult.rowCount > 0
    ) {
      throw new Error(
        `"${code}" koduyla kayıtlı bir market zaten var.`
      );
    }

    const result =
      await query(
        `
          INSERT INTO markets (
            name,
            code,
            is_active,
            created_at,
            updated_at
          )
          VALUES (
            $1,
            $2,
            TRUE,
            NOW(),
            NOW()
          )
          RETURNING
            id,
            name,
            code,
            is_active,
            created_at
        `,
        [
          name,
          code,
        ]
      );

    const market =
      result.rows[0];

    console.log(
      "\nMarket başarıyla oluşturuldu:"
    );

    console.log({
      id: market.id,
      name: market.name,
      code: market.code,
      isActive: market.is_active,
      createdAt: market.created_at,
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
    await createMarket();

  } catch (error) {
    console.error(
      "\nMarket oluşturulamadı:",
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