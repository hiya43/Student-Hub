/**
 * Recursively strips keys starting with '$' or containing '.' to prevent NoSQL injection
 * and strips prototype-pollution keys (__proto__, constructor, prototype).
 */
function sanitizeValue(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map(sanitizeValue);
  }
  const clean = {};
  for (const key of Object.keys(obj)) {
    if (
      key.startsWith('$') ||
      key.includes('.') ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      continue;
    }
    clean[key] = sanitizeValue(obj[key]);
  }
  return clean;
}

function noSqlSanitizer(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeValue(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeValue(req.params);
  }
  next();
}

/**
 * CSRF protection for cookie-authenticated state-changing requests.
 * Requests bearing an explicit Authorization Bearer token or originating from same-site
 * browser clients with X-Requested-With / Origin validation are verified.
 */
function csrfProtection(req, res, next) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  // If using explicit Bearer token header, browser CSRF does not automatically attach Authorization
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    return next();
  }

  // For cookie-based state-changing browser requests, validate Origin / Referer against allowed origins
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const renderUrl = (process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  const reqHostOrigin = req.get('host') ? `${req.protocol}://${req.get('host')}` : '';

  const isTrustedPrefix = (val) =>
    val === clientUrl ||
    val.startsWith(`${clientUrl}/`) ||
    (renderUrl && (val === renderUrl || val.startsWith(`${renderUrl}/`))) ||
    (reqHostOrigin && (val === reqHostOrigin || val.startsWith(`${reqHostOrigin}/`))) ||
    val.startsWith('http://localhost:') ||
    val.startsWith('http://127.0.0.1:');

  if (origin) {
    if (!isTrustedPrefix(origin)) {
      return res.status(403).json({ error: 'CSRF validation failed: untrusted origin.' });
    }
  } else if (referer) {
    if (!isTrustedPrefix(referer)) {
      return res.status(403).json({ error: 'CSRF validation failed: untrusted referer.' });
    }
  } else if (req.cookies && req.cookies.token && !req.headers['x-requested-with']) {
    // Cookie sent without Origin, Referer, or X-Requested-With
    return res.status(403).json({ error: 'CSRF validation failed: missing request verification header.' });
  }

  next();
}

module.exports = {
  noSqlSanitizer,
  csrfProtection,
};
