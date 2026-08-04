const express = require(
  "express"
);

const auth = require(
  "../../middleware/auth"
);

const productService = require(
  "./product.service"
);


const router = express.Router();


/**
 * Bu modüldeki bütün endpointler
 * giriş yapmış kullanıcı gerektirir.
 */
router.use(
  auth
);


/**
 * Kullanıcının marketindeki ürünleri listeler.
 *
 * GET /api/products
 *
 * Opsiyonel:
 * GET /api/products?search=kola
 * GET /api/products?includeInactive=true
 */
router.get(
  "/",
  async (req, res, next) => {
    try {
      const result =
        await productService.listProducts({
          userId: req.user.id,

          search:
            req.query.search,

          includeInactive:
            req.query.includeInactive ===
            "true",
        });

      res.status(200).json({
        success: true,
        data: result,
      });

    } catch (error) {
      next(error);
    }
  }
);


/**
 * Kullanıcının marketinde barkoda göre ürün getirir.
 *
 * GET /api/products/barcode/8691234567890
 */
router.get(
  "/barcode/:barcode",
  async (req, res, next) => {
    try {
      const result =
        await productService
          .getProductByBarcode({
            userId: req.user.id,
            barcode:
              req.params.barcode,
          });

      res.status(200).json({
        success: true,
        data: result,
      });

    } catch (error) {
      next(error);
    }
  }
);


module.exports = router;