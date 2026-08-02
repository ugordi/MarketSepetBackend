const authService = require("./auth.service");


/**
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const {
      username,
      password,
      deviceId,
      deviceName,
      platform,
      appVersion,
    } = req.body || {};

    const result = await authService.login({
      username,
      password,
      deviceId,
      deviceName,
      platform,
      appVersion,
    });

    res.status(200).json({
      success: true,
      message: "Giriş başarılı.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}


/**
 * POST /api/auth/refresh
 */
async function refresh(req, res, next) {
  try {
    const {
      refreshToken,
    } = req.body || {};

    const result =
      await authService.refreshSession(
        refreshToken
      );

    res.status(200).json({
      success: true,
      message: "Oturum yenilendi.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}


/**
 * POST /api/auth/logout
 *
 * auth middleware'den gelen req.user kullanılır.
 */
async function logout(req, res, next) {
  try {
    const result = await authService.logout({
      userId: req.user.id,
      deviceId: req.user.deviceId,
      sessionId: req.user.sessionId,
    });

    res.status(200).json({
      success: true,
      message: "Çıkış yapıldı.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}


/**
 * GET /api/auth/session
 */
async function getSession(req, res, next) {
  try {
    const result =
      await authService.getCurrentSession({
        userId: req.user.id,
        deviceId: req.user.deviceId,
        sessionId: req.user.sessionId,
      });

    res.status(200).json({
      success: true,
      message: "Oturum aktif.",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}


module.exports = {
  login,
  refresh,
  logout,
  getSession,
};