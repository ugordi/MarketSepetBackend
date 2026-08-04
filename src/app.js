const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const authRoutes =
  require("./modules/auth/auth.routes");

const userRoutes =
  require("./modules/users/user.routes");

const deviceRoutes =
  require("./modules/devices/device.routes");

const productRoutes =
  require("./modules/products/product.routes");

const syncRoutes =
  require("./modules/sync/sync.routes");

const {
  errorHandler,
} = require("./middleware/errorHandler");


const app = express();


/*
 * Express teknolojisini header içinde göstermez.
 */
app.disable(
  "x-powered-by"
);


/*
 * Temel güvenlik header'ları.
 */
app.use(
  helmet()
);


/*
 * Masaüstü uygulaması doğrudan HTTP isteği attığı için
 * CORS zorunlu değildir.
 *
 * Ancak ileride web paneli eklenirse sorun çıkmaması için
 * şimdilik açık bırakılır.
 */
app.use(
  cors({
    origin: true,
    credentials: false,
  })
);


/*
 * JSON istek gövdelerini okur.
 */
app.use(
  express.json({
    limit: "2mb",
  })
);


/*
 * Form formatındaki istek gövdelerini okur.
 */
app.use(
  express.urlencoded({
    extended: false,
    limit: "2mb",
  })
);


/*
 * Genel rate limit.
 *
 * Aynı IP adresi 15 dakika içinde
 * en fazla 5000 istek gönderebilir.
 */
const generalRateLimiter =
  rateLimit({
    windowMs:
      15 * 60 * 1000,

    limit:
      5000,

    standardHeaders:
      true,

    legacyHeaders:
      false,

    message: {
      success: false,
      message:
        "Çok fazla istek gönderildi. " +
        "Bir süre sonra tekrar deneyin.",
      code:
        "TOO_MANY_REQUESTS",
    },
  });


app.use(
  generalRateLimiter
);


/*
 * Basit ana endpoint.
 */
app.get(
  "/",
  (req, res) => {
    res.status(200).json({
      success: true,
      message:
        "uGoPOS API çalışıyor.",
      version:
        "1.0.0",
    });
  }
);


/*
 * Sağlık kontrolü.
 *
 * Yalnızca Express uygulamasının çalıştığını gösterir.
 */
app.get(
  "/api/health",
  (req, res) => {
    res.status(200).json({
      success: true,
      status:
        "online",

      uptimeSeconds:
        Math.floor(
          process.uptime()
        ),

      timestamp:
        new Date()
          .toISOString(),
    });
  }
);


/*
 * API modülleri.
 */
app.use(
  "/api/auth",
  authRoutes
);

app.use(
  "/api/users",
  userRoutes
);

app.use(
  "/api/devices",
  deviceRoutes
);

app.use(
  "/api/products",
  productRoutes
);

app.use(
  "/api/sync",
  syncRoutes
);


/*
 * Tanımlanmamış endpoint'ler.
 */
app.use(
  (req, res) => {
    res.status(404).json({
      success: false,
      message:
        "İstenen endpoint bulunamadı.",

      code:
        "ENDPOINT_NOT_FOUND",

      path:
        req.originalUrl,
    });
  }
);


/*
 * Merkezi hata yönetimi her zaman en sonda olmalı.
 */
app.use(
  errorHandler
);


module.exports = app;