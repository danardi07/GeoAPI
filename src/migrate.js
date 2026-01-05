const fs = require("fs");
const path = require("path");
const { createPool, getDbConfigFromEnv } = require("./db");
require("dotenv").config();

async function main() {
  const cfg = getDbConfigFromEnv();
  if (!cfg) {
    throw new Error(
      "DB config belum lengkap. Set DB_HOST, DB_USER, DB_NAME (dan optional DB_PASSWORD/DB_PORT) di .env"
    );
  }

  const pool = createPool();
  if (!pool) throw new Error("Gagal membuat pool MySQL.");

  const sqlPath = path.join(__dirname, "..", "sql", "001_create_geofences.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");

  await pool.query(sql);
  await pool.end();

  // eslint-disable-next-line no-console
  console.log("Migration OK: geofences table ready");
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("Migration failed:", err.message || err);
  process.exit(1);
});
