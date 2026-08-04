const {
  query,
} = require("../../db/connection");

const {
  AppError,
} = require("../../middleware/errorHandler");


/**
 * Kullanıcının bağlı olduğu aktif marketi getirir.
 */
async function getUserMarket(userId) {
  if (!userId) {
    throw new AppError(
      "Kullanıcı bilgisi eksik.",
      400,
      "USER_ID_REQUIRED"
    );
  }

  const result = await query(
    `
      SELECT
        m.id,
        m.name,
        m.code,
        m.is_active
      FROM users u

      INNER JOIN markets m
        ON m.id = u.market_id

      WHERE
        u.id = $1
        AND u.is_active = TRUE

      LIMIT 1
    `,
    [userId]
  );

  const market = result.rows[0];

  if (!market) {
    throw new AppError(
      "Kullanıcının market bilgisi bulunamadı.",
      404,
      "USER_MARKET_NOT_FOUND"
    );
  }

  if (!market.is_active) {
    throw new AppError(
      "Market hesabı aktif değil.",
      403,
      "MARKET_INACTIVE"
    );
  }

  return market;
}


/**
 * Kullanıcının marketindeki ürünleri listeler.
 */
async function listProducts({
  userId,
  search = "",
  includeInactive = false,
}) {
  const market = await getUserMarket(
    userId
  );

  const normalizedSearch = String(
    search || ""
  ).trim();

  const values = [
    market.id,
  ];

  let searchCondition = "";

  if (normalizedSearch) {
    values.push(
      `%${normalizedSearch}%`
    );

    searchCondition = `
      AND (
        p.barcode ILIKE $2
        OR p.name ILIKE $2
      )
    `;
  }

  const activeCondition =
    includeInactive
      ? ""
      : "AND p.is_active = TRUE";

  const result = await query(
    `
      SELECT
        p.id,
        p.barcode,
        p.name,
        p.sale_price_kurus,
        p.purchase_price_kurus,
        p.unit,
        p.is_active,
        p.created_at,
        p.updated_at

      FROM products p

      WHERE
        p.market_id = $1
        ${activeCondition}
        ${searchCondition}

      ORDER BY
        p.name ASC,
        p.barcode ASC
    `,
    values
  );

  return {
    market: {
      id: market.id,
      name: market.name,
      code: market.code,
    },

    count: result.rowCount,

    products: result.rows.map(
      mapProduct
    ),
  };
}


/**
 * Barkoda göre kullanıcının marketindeki ürünü getirir.
 */
async function getProductByBarcode({
  userId,
  barcode,
}) {
  const normalizedBarcode = String(
    barcode || ""
  ).trim();

  if (!normalizedBarcode) {
    throw new AppError(
      "Barkod zorunludur.",
      400,
      "BARCODE_REQUIRED"
    );
  }

  if (normalizedBarcode.length > 100) {
    throw new AppError(
      "Barkod en fazla 100 karakter olabilir.",
      400,
      "BARCODE_TOO_LONG"
    );
  }

  const market = await getUserMarket(
    userId
  );

  const result = await query(
    `
      SELECT
        p.id,
        p.barcode,
        p.name,
        p.sale_price_kurus,
        p.purchase_price_kurus,
        p.unit,
        p.is_active,
        p.created_at,
        p.updated_at

      FROM products p

      WHERE
        p.market_id = $1
        AND p.barcode = $2
        AND p.is_active = TRUE

      LIMIT 1
    `,
    [
      market.id,
      normalizedBarcode,
    ]
  );

  const product = result.rows[0];

  if (!product) {
    throw new AppError(
      "Bu barkoda ait ürün bulunamadı.",
      404,
      "PRODUCT_NOT_FOUND"
    );
  }

  return {
    market: {
      id: market.id,
      name: market.name,
      code: market.code,
    },

    product: mapProduct(
      product
    ),
  };
}


/**
 * PostgreSQL ürün kaydını API formatına çevirir.
 */
function mapProduct(product) {
  return {
    id: product.id,
    barcode: product.barcode,
    name: product.name,

    salePriceKurus:
      Number(product.sale_price_kurus),

    purchasePriceKurus:
      Number(product.purchase_price_kurus),

    unit: product.unit,

    isActive:
      product.is_active,

    createdAt:
      product.created_at,

    updatedAt:
      product.updated_at,
  };
}


module.exports = {
  listProducts,
  getProductByBarcode,
};