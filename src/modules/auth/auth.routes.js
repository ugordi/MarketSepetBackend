const express = require("express");

const authController =
  require("./auth.controller");

const auth =
  require("../../middleware/auth");


const router = express.Router();


/**
 * Kullanıcı girişi.
 *
 * POST /api/auth/login
 */
router.post(
  "/login",
  authController.login
);


/**
 * Access ve refresh token yenileme.
 *
 * POST /api/auth/refresh
 */
router.post(
  "/refresh",
  authController.refresh
);


/**
 * Mevcut oturum bilgisi.
 *
 * GET /api/auth/session
 */
router.get(
  "/session",
  auth,
  authController.getSession
);


/**
 * Kullanıcı çıkışı.
 *
 * POST /api/auth/logout
 */
router.post(
  "/logout",
  auth,
  authController.logout
);


module.exports = router;