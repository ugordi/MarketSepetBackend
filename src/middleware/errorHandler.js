/**
 * Uygulama içinde kontrollü hata üretmek için kullanacağımız sınıf.
 *
 * Örnek:
 * throw new AppError("Kullanıcı bulunamadı.", 404, "USER_NOT_FOUND");
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = "INTERNAL_ERROR", details = null) {
    super(message);

    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * PostgreSQL hata kodlarını anlaşılır API hatalarına çevirir.
 */
function normalizePostgresError(error) {
  // Unique constraint ihlali.
  if (error.code === "23505") {
    return new AppError(
      "Bu bilgilerle kayıtlı başka bir kayıt zaten bulunuyor.",
      409,
      "DUPLICATE_RECORD",
      {
        constraint: error.constraint || null,
      }
    );
  }

  // Foreign key ihlali.
  if (error.code === "23503") {
    return new AppError(
      "Bağlantılı kayıt bulunamadığı için işlem tamamlanamadı.",
      409,
      "FOREIGN_KEY_ERROR",
      {
        constraint: error.constraint || null,
      }
    );
  }

  // NOT NULL ihlali.
  if (error.code === "23502") {
    return new AppError(
      "Zorunlu bir alan eksik bırakıldı.",
      400,
      "REQUIRED_FIELD_MISSING",
      {
        column: error.column || null,
      }
    );
  }

  // Geçersiz veri türü.
  if (error.code === "22P02") {
    return new AppError(
      "Gönderilen değerlerden biri geçersiz formatta.",
      400,
      "INVALID_DATA_FORMAT"
    );
  }

  return error;
}

/**
 * Express merkezi hata middleware'i.
 *
 * Dört parametresi olması zorunludur:
 * error, req, res, next
 */
function errorHandler(error, req, res, next) {
  const normalizedError = normalizePostgresError(error);

  const statusCode = normalizedError.statusCode || 500;
  const isServerError = statusCode >= 500;

  console.error("API hatası:", {
    method: req.method,
    path: req.originalUrl,
    statusCode,
    code: normalizedError.code,
    message: normalizedError.message,
    stack:
      process.env.NODE_ENV === "development"
        ? normalizedError.stack
        : undefined,
  });

  const response = {
    success: false,
    message: isServerError
      ? "Sunucuda beklenmeyen bir hata oluştu."
      : normalizedError.message,
    code: normalizedError.code || "INTERNAL_ERROR",
  };

  if (!isServerError && normalizedError.details) {
    response.details = normalizedError.details;
  }

  if (process.env.NODE_ENV === "development" && isServerError) {
    response.debug = {
      message: normalizedError.message,
      stack: normalizedError.stack,
    };
  }

  res.status(statusCode).json(response);
}

module.exports = {
  AppError,
  errorHandler,
};