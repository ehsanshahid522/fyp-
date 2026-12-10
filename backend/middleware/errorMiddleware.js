const errorHandler = (err, _req, res, _next) => {
  const allowedStatuses = new Set([400, 401, 403, 404, 409, 413, 422, 503]);
  const status = Number.isInteger(err.status) && allowedStatuses.has(err.status)
    ? err.status
    : 500;
  const code = status === 500
    ? 'INTERNAL_ERROR'
    : status === 413
      ? 'REQUEST_TOO_LARGE'
      : status === 400
        ? 'INVALID_REQUEST'
        : (typeof err.code === 'string' ? err.code : `HTTP_${status}`);
  console.error('Unhandled API error:', err.name || 'UnknownError', err.code || code);
  res.status(status).json({
    message: status === 413
      ? 'Request body is too large.'
      : status === 400
        ? 'Request body is malformed.'
        : 'Internal server error.',
    code,
  });
};

module.exports = errorHandler;
