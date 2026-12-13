/**
 * Reusable Zod request body validation middleware.
 * Strips unrecognized fields and returns HTTP 400 with structured field errors on failure.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));

      return res.status(400).json({
        error: details.map((item) => item.message).join('; '),
        details,
      });
    }

    req.body = result.data;
    return next();
  };
}
