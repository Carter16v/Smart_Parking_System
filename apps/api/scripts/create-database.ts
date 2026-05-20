/**
 * Creates the MySQL database from DATABASE_URL if it does not exist.
 * Run: npx tsx scripts/create-database.ts
 */
import "dotenv/config";
import { createConnection } from "mysql2/promise";

const url = process.env.DATABASE_URL;
if (!url || !url.startsWith("mysql")) {
  console.error("DATABASE_URL (MySQL) is required.");
  process.exit(1);
}

let user = "";
let password = "";
let host = "";
let port = "3306";
let database = "";

try {
  const parsed = new URL(url);
  user = decodeURIComponent(parsed.username || "");
  password = decodeURIComponent(parsed.password || "");
  host = parsed.hostname || "localhost";
  port = parsed.port || "3306";
  database = parsed.pathname.replace(/^\//, "");
} catch {
  console.error("DATABASE_URL format: mysql://user:password@host:port/database");
  process.exit(1);
}

if (!user || !database) {
  console.error("DATABASE_URL must include username and database name.");
  process.exit(1);
}

async function main() {
  const connection = await createConnection({
    host,
    port: Number(port),
    user,
    password,
    multipleStatements: true,
  });
  await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
  console.log(`Database '${database}' ready.`);
  await connection.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
