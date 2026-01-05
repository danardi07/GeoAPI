const mysql = require("mysql2/promise");
const { parseNumber } = require("./geo");

function getDbConfigFromEnv() {
  const host = process.env.DB_HOST;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const database = process.env.DB_NAME;
  const port = parseNumber(process.env.DB_PORT) ?? 3306;

  if (!host || !user || !database) return null;

  return {
    host,
    user,
    password,
    database,
    port,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  };
}

function createPool() {
  const cfg = getDbConfigFromEnv();
  if (!cfg) return null;
  return mysql.createPool(cfg);
}

module.exports = {
  createPool,
  getDbConfigFromEnv
};
