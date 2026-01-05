const crypto = require("crypto");

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function extractApiKey(req) {
  const headerKey = req.header("x-api-key");
  if (headerKey) return String(headerKey);

  const auth = req.header("authorization");
  if (!auth) return null;

  const m = String(auth).match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}

function requireApiKey(options = {}) {
  const { allowPaths = [] } = options;

  return (req, res, next) => {
    const configuredKey = (process.env.API_KEY || "").trim();

    // Dev-friendly: kalau API_KEY belum di-set, jangan blok.
    if (!configuredKey) return next();

    if (allowPaths.includes(req.path)) return next();

    const provided = extractApiKey(req);
    if (provided && safeEqual(provided, configuredKey)) return next();

    return res.status(401).json({
      ok: false,
      status: "unauthorized",
      reason: "API key required. Provide x-api-key header (or Authorization: Bearer <key>)."
    });
  };
}

module.exports = {
  requireApiKey
};
