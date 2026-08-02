const express = require("express");

const auth =
  require("../../middleware/auth");

const userService =
  require("./user.service");


const router = express.Router();


/**
 * Giriş yapan kullanıcının bilgilerini getirir.
 *
 * GET /api/users/me
 *
 * Header:
 * Authorization: Bearer ACCESS_TOKEN
 */
router.get(
  "/me",
  auth,
  async (req, res, next) => {
    try {
      const user =
        await userService.getCurrentUser({
          userId: req.user.id,
          deviceId: req.user.deviceId,
        });

      res.status(200).json({
        success: true,
        message: "Kullanıcı bilgileri getirildi.",
        data: {
          user,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);


module.exports = router;