const express = require("express");

const auth =
  require("../../middleware/auth");

const syncService =
  require("./sync.service");


const router = express.Router();


/**
 * Lokal uygulamadaki senkronizasyon olaylarını sunucuya gönderir.
 *
 * POST /api/sync/push
 *
 * Header:
 * Authorization: Bearer ACCESS_TOKEN
 *
 * Body:
 * {
 *   "events": [
 *     {
 *       "eventId": "UUID",
 *       "eventType": "SALE_CREATED",
 *       "payload": {}
 *     }
 *   ]
 * }
 */
router.post(
  "/push",
  auth,
  async (req, res, next) => {
    try {
      const {
        events,
      } = req.body || {};

      const result =
        await syncService.pushEvents({
          userId: req.user.id,
          deviceId: req.user.deviceId,
          events,
        });

      res.status(200).json({
        success: true,
        message: "Senkronizasyon olayları alındı.",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }
);


module.exports = router;