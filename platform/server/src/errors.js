'use strict';
const { ZodError } = require('zod');

class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status; this.code = code; this.fields = fields;
  }
}
const bad = (message, fields) => new HttpError(400, 'validation', message, fields);
const notFound = (what = 'Resource') => new HttpError(404, 'not_found', `${what} not found`);
const forbidden = (message = 'You do not have permission to do that') => new HttpError(403, 'forbidden', message);
const conflict = message => new HttpError(409, 'conflict', message);

/** Validates data with a zod schema; throws a 400 listing the offending fields. */
function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (r.success) return r.data;
  const fields = {};
  for (const i of r.error.issues) fields[i.path.join('.') || '_'] = fields[i.path.join('.') || '_'] || i.message;
  throw bad('Please check the highlighted fields', fields);
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof ZodError) err = bad('Invalid data');
  if (err.type === 'entity.parse.failed') err = bad('Request body is not valid JSON');
  if (err.type === 'entity.too.large') err = new HttpError(413, 'too_large', 'Request is too large');
  if (err.code === 'LIMIT_FILE_SIZE') err = new HttpError(413, 'too_large', 'File is too large (max 2.5 MB)');
  if (err.code === '23505') err = conflict('That value already exists');
  if (err.code === '23503') err = conflict('This item is still used elsewhere');
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: { code: err.code || 'server_error', message: status >= 500 ? 'Something went wrong on the server' : err.message, fields: err.fields } });
}

module.exports = { HttpError, bad, notFound, forbidden, conflict, parse, errorHandler };
