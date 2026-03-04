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

const match = url.match(/mysql:\/\/([^:]+):([^@]+)@([^/]+)\/([^/?]+)/);
if (!match) {
  console.error("DATABASE_URL format: mysql://user:password@host:port/database");
  process.exit(1);
}

const [, user, password, hostPort, database] = match;
const [host, port = "3306"] = hostPort.split(":");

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
