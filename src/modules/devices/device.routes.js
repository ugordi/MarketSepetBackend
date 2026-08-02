const express = require("express");

const auth =
  require("../../middleware/auth");

const deviceService =
  require("./device.service");


const router = express.Router();


/**
 * Giriş yapan kullanıcının aktif cihazını getirir.
 *
 * GET /api/devices/current
 */
router.get(
  "/current",
  auth,
  async (req, res, next) => {
    try {
      const device =
        await deviceService.getCurrentDevice({
          userId: req.user.id,
          deviceId: req.user.deviceId,
        });

      res.status(200).json({
        success: true,
        message: "Aktif cihaz bilgisi getirildi.",
        data: {
          device,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);


/**
 * Cihazın aktif olduğunu sunucuya bildirir.
 *
 * POST /api/devices/heartbeat
 *
 * Body örneği:
 * {
 *   "appVersion": "1.0.0"
 * }
 */
router.post(
  "/heartbeat",
  auth,
  async (req, res, next) => {
    try {
      const {
        appVersion,
      } = req.body || {};

      const device =
        await deviceService.heartbeat({
          userId: req.user.id,
          deviceId: req.user.deviceId,
          appVersion,
        });

      res.status(200).json({
        success: true,
        message: "Cihaz bağlantısı güncellendi.",
        data: {
          device,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);


module.exports = router;