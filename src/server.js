
const app = require("./app");
const config = require("./config");

const {
  testDatabaseConnection,
  closeDatabaseConnection,
} = require("./db/connection");


let server;


/**
 * Backend'i başlatır.
 */
async function startServer() {
  try {
    const databaseInfo =
      await testDatabaseConnection();

    console.log("PostgreSQL bağlantısı başarılı:", {
      database: databaseInfo.database_name,
      user: databaseInfo.database_user,
      serverTime: databaseInfo.server_time,
    });

    server = app.listen(
      config.port,
      () => {
        console.log(
          `Market POS backend çalışıyor: http://localhost:${config.port}`
        );

        console.log(
          `Ortam: ${config.nodeEnv}`
        );
      }
    );
  } catch (error) {
    console.error(
      "Backend başlatılamadı:",
      error.message
    );

    process.exit(1);
  }
}


/**
 * Backend'i güvenli şekilde kapatır.
 */
async function shutdown(signal) {
  console.log(
    `\n${signal} alındı. Sunucu kapatılıyor...`
  );

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            return reject(error);
          }

          resolve();
        });
      });
    }

    await closeDatabaseConnection();

    console.log(
      "HTTP sunucusu ve PostgreSQL bağlantısı kapatıldı."
    );

    process.exit(0);
  } catch (error) {
    console.error(
      "Sunucu kapatılırken hata oluştu:",
      error.message
    );

    process.exit(1);
  }
}


/*
 * Terminalde Ctrl + C basıldığında.
 */
process.on(
  "SIGINT",
  () => shutdown("SIGINT")
);


/*
 * PM2, Docker veya Linux kapatma sinyali gönderdiğinde.
 */
process.on(
  "SIGTERM",
  () => shutdown("SIGTERM")
);


/*
 * Yakalanmamış Promise hataları.
 */
process.on(
  "unhandledRejection",
  (reason) => {
    console.error(
      "Yakalanmamış Promise hatası:",
      reason
    );
  }
);


/*
 * Yakalanmamış uygulama hataları.
 */
process.on(
  "uncaughtException",
  (error) => {
    console.error(
      "Yakalanmamış uygulama hatası:",
      error
    );

    process.exit(1);
  }
);


startServer();