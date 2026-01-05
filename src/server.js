const path = require("path");
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const { distanceMeters, parseNumber, isValidLatLng } = require("./geo");
const { createPool } = require("./db");
const { requireApiKey } = require("./auth");

dotenv.config();

const app = express();

const dbPool = createPool();

function parseBooleanEnv(value) {
  if (value === undefined || value === null) return null;
  const v = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(v)) return true;
  if (["0", "false", "no", "n", "off"].includes(v)) return false;
  return null;
}

function getCorsOptionsFromEnv() {
  const enabled = parseBooleanEnv(process.env.CORS_ENABLED);
  const originsRaw = String(process.env.CORS_ALLOWED_ORIGINS || "").trim();
  const allowCredentials = parseBooleanEnv(process.env.CORS_ALLOW_CREDENTIALS) ?? false;

  // Default: jika tidak ada setting, CORS tidak aktif (lebih aman).
  const isEnabled = enabled !== null ? enabled : Boolean(originsRaw);
  if (!isEnabled) return null;

  const allowedHeaders = ["Content-Type", "Authorization", "x-api-key"];

  // `*` = allow all origins.
  if (originsRaw === "*") {
    return {
      origin: "*",
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders,
      credentials: allowCredentials
    };
  }

  const originList = originsRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    origin: (origin, cb) => {
      // Non-browser / server-to-server (no Origin header)
      if (!origin) return cb(null, true);

      if (originList.includes(origin)) return cb(null, true);
      return cb(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders,
    credentials: allowCredentials
  };
}

app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: false }));

// CORS (optional). Applied to /api only.
const corsOptions = getCorsOptionsFromEnv();
if (corsOptions) {
  app.use("/api", cors(corsOptions));
  app.options("/api/*", cors(corsOptions));
}

// Protect API routes with optional API key
app.use(
  "/api",
  requireApiKey({
    allowPaths: ["/health"]
  })
);

// Static website for testing
app.use(express.static(path.join(__dirname, "..", "public")));

// Tile proxy for Leaflet (OpenStreetMap)
// This avoids browser/adblock/corporate-network blocking tile domains.
app.get("/tiles/:z/:x/:y.png", async (req, res) => {
  const z = String(req.params.z || "");
  const x = String(req.params.x || "");
  const y = String(req.params.y || "");

  if (!/^\d+$/.test(z) || !/^\d+$/.test(x) || !/^\d+$/.test(y)) {
    return res.status(400).send("Invalid tile coordinates");
  }

  const url = `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

  try {
    const upstream = await fetch(url, {
      headers: {
        // OSM recommends setting a UA; keep it simple.
        "User-Agent": "GeofenceAPI/1.0 (tile-proxy)"
      }
    });

    if (!upstream.ok) {
      return res.status(502).send(`Tile upstream error: ${upstream.status}`);
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");

    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(502).send("Tile proxy failed");
  }
});

function getDefaultGeofence() {
  const centerLat = parseNumber(process.env.GEOFENCE_CENTER_LAT);
  const centerLng = parseNumber(process.env.GEOFENCE_CENTER_LNG);
  const radiusM = parseNumber(process.env.GEOFENCE_RADIUS_M);

  if (!isValidLatLng(centerLat, centerLng) || radiusM === null || radiusM <= 0) {
    return null;
  }

  return { centerLat, centerLng, radiusM };
}

async function getGeofenceFromDbById(id) {
  if (!dbPool) return null;
  const geofenceId = parseNumber(id);
  if (!geofenceId || geofenceId <= 0) return null;

  const [rows] = await dbPool.query(
    "SELECT id, name, center_lat, center_lng, radius_m, created_at, updated_at FROM geofences WHERE id = ? LIMIT 1",
    [geofenceId]
  );

  const row = rows && rows[0];
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    centerLat: Number(row.center_lat),
    centerLng: Number(row.center_lng),
    radiusM: Number(row.radius_m),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getDefaultGeofenceFromDb() {
  const defaultId = (process.env.DEFAULT_GEOFENCE_ID || "").trim();
  if (!defaultId) return null;
  return getGeofenceFromDbById(defaultId);
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "geofence-api", time: new Date().toISOString() });
});

// CRUD Geofence (MySQL)
app.get("/api/geofences", async (req, res) => {
  if (!dbPool) {
    return res.status(500).json({
      ok: false,
      status: "error",
      reason: "DB belum dikonfigurasi. Set DB_HOST, DB_USER, DB_NAME di .env"
    });
  }

  try {
    const [rows] = await dbPool.query(
      "SELECT id, name, center_lat, center_lng, radius_m, created_at, updated_at FROM geofences ORDER BY id DESC"
    );

    const data = (rows || []).map((r) => ({
      id: r.id,
      name: r.name,
      centerLat: Number(r.center_lat),
      centerLng: Number(r.center_lng),
      radiusM: Number(r.radius_m),
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));

    return res.json({ ok: true, data });
  } catch (err) {
    return res.status(500).json({ ok: false, status: "error", reason: err.message || String(err) });
  }
});

app.get("/api/geofences/:id", async (req, res) => {
  try {
    const data = await getGeofenceFromDbById(req.params.id);
    if (!data) {
      return res.status(404).json({ ok: false, status: "error", reason: "Geofence tidak ditemukan" });
    }
    return res.json({ ok: true, data });
  } catch (err) {
    return res.status(500).json({ ok: false, status: "error", reason: err.message || String(err) });
  }
});

app.post("/api/geofences", async (req, res) => {
  if (!dbPool) {
    return res.status(500).json({
      ok: false,
      status: "error",
      reason: "DB belum dikonfigurasi. Set DB_HOST, DB_USER, DB_NAME di .env"
    });
  }

  const name = String(req.body.name || "").trim();
  const centerLat = parseNumber(req.body.centerLat);
  const centerLng = parseNumber(req.body.centerLng);
  const radiusM = parseNumber(req.body.radiusM);

  if (!name) {
    return res.status(400).json({ ok: false, status: "error", reason: "name wajib" });
  }
  if (!isValidLatLng(centerLat, centerLng)) {
    return res.status(400).json({ ok: false, status: "error", reason: "centerLat/centerLng tidak valid" });
  }
  if (radiusM === null || radiusM <= 0) {
    return res.status(400).json({ ok: false, status: "error", reason: "radiusM harus > 0" });
  }

  try {
    const [result] = await dbPool.query(
      "INSERT INTO geofences (name, center_lat, center_lng, radius_m) VALUES (?, ?, ?, ?)",
      [name, centerLat, centerLng, radiusM]
    );
    const id = result && result.insertId;
    const data = await getGeofenceFromDbById(id);
    return res.status(201).json({ ok: true, data });
  } catch (err) {
    return res.status(500).json({ ok: false, status: "error", reason: err.message || String(err) });
  }
});

app.put("/api/geofences/:id", async (req, res) => {
  if (!dbPool) {
    return res.status(500).json({
      ok: false,
      status: "error",
      reason: "DB belum dikonfigurasi. Set DB_HOST, DB_USER, DB_NAME di .env"
    });
  }

  const geofenceId = parseNumber(req.params.id);
  if (!geofenceId || geofenceId <= 0) {
    return res.status(400).json({ ok: false, status: "error", reason: "id tidak valid" });
  }

  const name = req.body.name === undefined ? undefined : String(req.body.name || "").trim();
  const centerLat = req.body.centerLat === undefined ? undefined : parseNumber(req.body.centerLat);
  const centerLng = req.body.centerLng === undefined ? undefined : parseNumber(req.body.centerLng);
  const radiusM = req.body.radiusM === undefined ? undefined : parseNumber(req.body.radiusM);

  if (name !== undefined && !name) {
    return res.status(400).json({ ok: false, status: "error", reason: "name tidak boleh kosong" });
  }
  if ((centerLat !== undefined || centerLng !== undefined) && !isValidLatLng(centerLat, centerLng)) {
    return res.status(400).json({ ok: false, status: "error", reason: "centerLat/centerLng tidak valid" });
  }
  if (radiusM !== undefined && (radiusM === null || radiusM <= 0)) {
    return res.status(400).json({ ok: false, status: "error", reason: "radiusM harus > 0" });
  }

  try {
    const existing = await getGeofenceFromDbById(geofenceId);
    if (!existing) {
      return res.status(404).json({ ok: false, status: "error", reason: "Geofence tidak ditemukan" });
    }

    const newName = name !== undefined ? name : existing.name;
    const newCenterLat = centerLat !== undefined ? centerLat : existing.centerLat;
    const newCenterLng = centerLng !== undefined ? centerLng : existing.centerLng;
    const newRadiusM = radiusM !== undefined ? radiusM : existing.radiusM;

    await dbPool.query(
      "UPDATE geofences SET name = ?, center_lat = ?, center_lng = ?, radius_m = ? WHERE id = ?",
      [newName, newCenterLat, newCenterLng, newRadiusM, geofenceId]
    );

    const data = await getGeofenceFromDbById(geofenceId);
    return res.json({ ok: true, data });
  } catch (err) {
    return res.status(500).json({ ok: false, status: "error", reason: err.message || String(err) });
  }
});

app.delete("/api/geofences/:id", async (req, res) => {
  if (!dbPool) {
    return res.status(500).json({
      ok: false,
      status: "error",
      reason: "DB belum dikonfigurasi. Set DB_HOST, DB_USER, DB_NAME di .env"
    });
  }

  const geofenceId = parseNumber(req.params.id);
  if (!geofenceId || geofenceId <= 0) {
    return res.status(400).json({ ok: false, status: "error", reason: "id tidak valid" });
  }

  try {
    const [result] = await dbPool.query("DELETE FROM geofences WHERE id = ?", [geofenceId]);
    const affected = result && result.affectedRows;
    if (!affected) {
      return res.status(404).json({ ok: false, status: "error", reason: "Geofence tidak ditemukan" });
    }
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ ok: false, status: "error", reason: err.message || String(err) });
  }
});

// POST /api/attendance/check
// Body: { lat, lng, centerLat?, centerLng?, radiusM? }
// - If centerLat/centerLng/radiusM omitted, uses .env default geofence.
app.post("/api/attendance/check", (req, res) => {
  const lat = parseNumber(req.body.lat);
  const lng = parseNumber(req.body.lng);

  if (!isValidLatLng(lat, lng)) {
    return res.status(400).json({
      ok: false,
      status: "rejected",
      reason: "Invalid lat/lng. Expected numbers with lat [-90..90] and lng [-180..180]."
    });
  }

  // NOTE: handler dibuat async via wrapper kecil agar tetap kompatibel dengan struktur existing
  (async () => {
    // 1) Explicit geofence in request
    let centerLat = parseNumber(req.body.centerLat);
    let centerLng = parseNumber(req.body.centerLng);
    let radiusM = parseNumber(req.body.radiusM);

    let geofenceMeta = null;

    if (!isValidLatLng(centerLat, centerLng) || radiusM === null || radiusM <= 0) {
      // 2) geofenceId from request (body or query)
      const geofenceId = req.body.geofenceId ?? req.query.geofenceId;
      const fromDb = await getGeofenceFromDbById(geofenceId);
      if (fromDb) {
        centerLat = fromDb.centerLat;
        centerLng = fromDb.centerLng;
        radiusM = fromDb.radiusM;
        geofenceMeta = { source: "db", id: fromDb.id, name: fromDb.name };
      }
    }

    if (!isValidLatLng(centerLat, centerLng) || radiusM === null || radiusM <= 0) {
      // 3) DEFAULT_GEOFENCE_ID from env
      const def = await getDefaultGeofenceFromDb();
      if (def) {
        centerLat = def.centerLat;
        centerLng = def.centerLng;
        radiusM = def.radiusM;
        geofenceMeta = { source: "db", id: def.id, name: def.name };
      }
    }

    if (!isValidLatLng(centerLat, centerLng) || radiusM === null || radiusM <= 0) {
      // 4) Fallback: env default lat/lng/radius
      const fallback = getDefaultGeofence();
      if (!fallback) {
        return res.status(500).json({
          ok: false,
          status: "error",
          reason:
            "Default geofence not configured. Set DEFAULT_GEOFENCE_ID (MySQL) or set GEOFENCE_CENTER_LAT/GEOFENCE_CENTER_LNG/GEOFENCE_RADIUS_M, or send geofenceId or centerLat/centerLng/radiusM in request."
        });
      }

      centerLat = fallback.centerLat;
      centerLng = fallback.centerLng;
      radiusM = fallback.radiusM;
      geofenceMeta = { source: "env" };
    }

    const distanceM = distanceMeters(lat, lng, centerLat, centerLng);
    const allowed = distanceM <= radiusM;

    return res.json({
      ok: true,
      status: allowed ? "success" : "rejected",
      allowed,
      distanceM: Math.round(distanceM * 100) / 100,
      radiusM,
      geofence: {
        centerLat,
        centerLng,
        ...(geofenceMeta ? geofenceMeta : {})
      },
      message: allowed
        ? "Approved: inside geofence radius."
        : "Rejected: outside geofence radius."
    });
  })().catch((err) => {
    return res.status(500).json({ ok: false, status: "error", reason: err.message || String(err) });
  });
});

// Basic 404 for API routes
app.use("/api", (req, res) => {
  res.status(404).json({ ok: false, status: "error", reason: "Not found" });
});

const port = parseNumber(process.env.PORT) ?? 3000;
const server = app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`GeofenceAPI running on http://localhost:${port}`);
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    // eslint-disable-next-line no-console
    console.error(`Port ${port} sudah dipakai proses lain (EADDRINUSE).`);
    // eslint-disable-next-line no-console
    console.error(
      "Tutup proses yang memakai port itu, atau set PORT di .env (contoh: PORT=3001)."
    );
    process.exit(1);
  }

  throw err;
});
