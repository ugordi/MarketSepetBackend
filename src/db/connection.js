const { Pool } = require("pg");
const config = require("../config");

const pool = new Pool({
  host: config.database.host,
  port: config.database.port,
  database: config.database.name,
  user: config.database.user,
  password: config.database.password,

  // Aynı anda açık tutulabilecek maksimum bağlantı.
  max: 10,

  // Boşta kalan bağlantıyı 30 saniye sonra kapatır.
  idleTimeoutMillis: 30_000,

  // PostgreSQL'e 5 saniyede bağlanamazsa hata verir.
  connectionTimeoutMillis: 5_000,

  // Lokal geliştirmede SSL kullanılmaz.
  // Canlı sunucuya geçtiğimizde config üzerinden açacağız.
  ssl: false,
});

/**
 * Pool içinde beklenmeyen bir bağlantı hatası oluşursa burası çalışır.
 */
pool.on("error", (error) => {
  console.error("Beklenmeyen PostgreSQL pool hatası:", error);
});

/**
 * Normal SQL sorguları için ortak yardımcı fonksiyon.
 *
 * Örnek:
 * const result = await query(
 *   "SELECT * FROM users WHERE username = $1",
 *   ["market01"]
 * );
 */
async function query(text, params = []) {
  const startTime = Date.now();

  try {
    const result = await pool.query(text, params);

    if (config.nodeEnv === "development") {
      const duration = Date.now() - startTime;

      console.log("PostgreSQL sorgusu tamamlandı:", {
        durationMs: duration,
        rowCount: result.rowCount,
      });
    }

    return result;
  } catch (error) {
    console.error("PostgreSQL sorgu hatası:", {
      message: error.message,
      code: error.code,
    });

    throw error;
  }
}

/**
 * Backend başlarken PostgreSQL bağlantısını kontrol eder.
 */
async function testDatabaseConnection() {
  const result = await query(`
    SELECT
      NOW() AS server_time,
      current_database() AS database_name,
      current_user AS database_user
  `);

  return result.rows[0];
}

/**
 * Birden fazla SQL işlemini tek transaction içinde çalıştırır.
 *
 * Kullanım:
 *
 * await withTransaction(async (client) => {
 *   await client.query("INSERT ...");
 *   await client.query("UPDATE ...");
 * });
 *
 * İşlemlerden biri hata verirse otomatik ROLLBACK yapılır.
 */
async function withTransaction(callback) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await callback(client);

    await client.query("COMMIT");

    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Backend kapanırken PostgreSQL bağlantılarını düzgün kapatır.
 */
async function closeDatabaseConnection() {
  await pool.end();
}

module.exports = {
  pool,
  query,
  testDatabaseConnection,
  withTransaction,
  closeDatabaseConnection,
};