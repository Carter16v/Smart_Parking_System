import "dotenv/config";
import { app } from "./app.js";
import { env } from "./env.js";
import { prisma } from "./lib/prisma.js";
import { loadJwtSecretOverride } from "./lib/jwt-secret.js";

async function main() {
  await loadJwtSecretOverride(prisma);
  app.listen(env.PORT, "0.0.0.0", () => {
    console.log(`API listening on http://localhost:${env.PORT} (and LAN on port ${env.PORT})`);
  });
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
