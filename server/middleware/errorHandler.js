/**
 * Fallback middleware for unmatched Express routes.
 */
export function notFound(req, _res, next) {
  const err = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  err.statusCode = 404;
  next(err);
}

/**
 * Centralized error handler normalizing Mongoose, MongoDB duplicate key,
 * malformed JSON, and operational HTTP errors into consistent JSON responses.
 */
export function errorHandler(err, req, res, _next) {
  // Mongoose schema validation error
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((item) => item.message);
    return res.status(400).json({
      error: messages.join('; '),
    });
  }

  // Mongoose ObjectId cast failure (malformed :id parameter)
  if (err.name === 'CastError') {
    return res.status(400).json({
      error: `Invalid ${err.path}: ${err.value}`,
    });
  }

  // MongoDB unique index violation (duplicate key)
  if (err.code === 11000) {
    const duplicateFields = Object.keys(err.keyPattern || err.keyValue || {});
    const fieldLabel = duplicateFields.length > 0 ? duplicateFields.join(', ') : 'resource';
    return res.status(409).json({
      error: `Duplicate value for ${fieldLabel}`,
    });
  }

  // Malformed JSON request payload
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: 'Invalid JSON payload',
    });
  }

  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err);
  }

  return res.status(statusCode).json({
    error:
      statusCode >= 500 && process.env.NODE_ENV === 'production'
        ? 'Internal server error'
        : err.message || 'Internal server error',
  });
}
