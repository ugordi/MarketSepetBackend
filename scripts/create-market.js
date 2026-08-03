const readline = require("readline");

const {
  pool,
} = require("../src/db/connection");


const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});


/**
 * Terminalden kullanıcı girdisi alır.
 */
function askQuestion(question) {
  return new Promise((resolve) => {
    rl.question(
      question,
      (answer) => {
        resolve(answer.trim());
      }
    );
  });
}


/**
 * Market adını kontrol eder.
 */
function validateMarketName(name) {
  if (typeof name !== "string") {
    throw new Error(
      "Market adı metin formatında olmalıdır."
    );
  }

  const normalizedName = name.trim();

  if (normalizedName.length < 2) {
    throw new Error(
      "Market adı en az 2 karakter olmalıdır."
    );
  }

  if (normalizedName.length > 255) {
    throw new Error(
      "Market adı en fazla 255 karakter olabilir."
    );
  }

  return normalizedName;
}


/**
 * Market kodunu temizler ve kontrol eder.
 *
 * Örnek:
 * uğur market
 * UGUR_MARKET
 */
function normalizeMarketCode(code) {
  if (typeof code !== "string") {
    throw new Error(
      "Market kodu metin formatında olmalıdır."
    );
  }

  const normalizedCode = code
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

  if (normalizedCode.length < 2) {
    throw new Error(
      "Market kodu en az 2 karakter olmalıdır."
    );
  }

  if (normalizedCode.length > 50) {
    throw new Error(
      "Market kodu en fazla 50 karakter olabilir."
    );
  }

  return normalizedCode;
}


/**
 * Market kodunun daha önce kullanılıp kullanılmadığını kontrol eder.
 */
async function findMarketByCode(
  client,
  marketCode
) {
  const result = await client.query(
    `
      SELECT
        id,
        name,
        code,
        is_active
      FROM markets
      WHERE LOWER(code) = LOWER($1)
      LIMIT 1
    `,
    [marketCode]
  );

  return result.rows[0] || null;
}


/**
 * Yeni market kaydı oluşturur.
 */
async function createMarket(
  client,
  {
    name,
    code,
  }
) {
  const result = await client.query(
    `
      INSERT INTO markets (
        name,
        code,
        is_active
      )
      VALUES (
        $1,
        $2,
        TRUE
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

  return result.rows[0];
}


/**
 * Script başlangıç fonksiyonu.
 */
async function main() {
  let client;

  try {
    console.log("");
    console.log("================================");
    console.log("       Yeni Market Oluştur");
    console.log("================================");
    console.log("");

    const marketNameInput = await askQuestion(
      "Market adı: "
    );

    const marketName = validateMarketName(
      marketNameInput
    );

    const suggestedCode = normalizeMarketCode(
      marketName
    );

    const marketCodeInput = await askQuestion(
      `Market kodu [${suggestedCode}]: `
    );

    const marketCode = normalizeMarketCode(
      marketCodeInput || suggestedCode
    );

    console.log("");
    console.log("Girilen bilgiler:");
    console.log(`Market adı : ${marketName}`);
    console.log(`Market kodu: ${marketCode}`);
    console.log("");

    const confirmation = await askQuestion(
      "Market oluşturulsun mu? (E/H): "
    );

    if (
      !["E", "EVET", "Y", "YES"].includes(
        confirmation.toLocaleUpperCase("tr-TR")
      )
    ) {
      console.log("");
      console.log("İşlem iptal edildi.");
      return;
    }

    client = await pool.connect();

    await client.query("BEGIN");

    const existingMarket = await findMarketByCode(
      client,
      marketCode
    );

    if (existingMarket) {
      throw new Error(
        `"${marketCode}" koduyla kayıtlı bir market zaten var: ${existingMarket.name}`
      );
    }

    const market = await createMarket(
      client,
      {
        name: marketName,
        code: marketCode,
      }
    );

    await client.query("COMMIT");

    console.log("");
    console.log("✅ Market başarıyla oluşturuldu.");
    console.log("");
    console.log(`ID         : ${market.id}`);
    console.log(`Market adı : ${market.name}`);
    console.log(`Market kodu: ${market.code}`);
    console.log(
      `Durum      : ${
        market.is_active
          ? "AKTİF"
          : "PASİF"
      }`
    );
    console.log(`Oluşturulma: ${market.created_at}`);
    console.log("");
    console.log(
      "Şimdi npm run create-user komutuyla bu markete kullanıcı ekleyebilirsiniz."
    );

  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Rollback hatası ana hatayı ezmesin.
      }
    }

    console.error("");
    console.error(
      "❌ Market oluşturulamadı:"
    );
    console.error(
      error.message || error
    );

    process.exitCode = 1;

  } finally {
    rl.close();

    if (client) {
      client.release();
    }

    await pool.end();
  }
}


main();