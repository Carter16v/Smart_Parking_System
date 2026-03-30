import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type CityPreset = {
  city: string;
  baseLat: number;
  baseLng: number;
};

const PRESETS: CityPreset[] = [
  // Approximate city centers (good enough for default “nearby zones”).
  { city: "Gweru", baseLat: -19.4506, baseLng: 29.8167 },
  { city: "Bindura", baseLat: -17.3019, baseLng: 31.3306 },
];

function spreadPoint(index: number, baseLat: number, baseLng: number) {
  // ~0.003 degrees ≈ a few hundred meters. Keeps zones from sitting on same marker.
  const latOffset = 0.003 * (index % 4);
  const lngOffset = 0.003 * Math.floor(index / 4);
  return {
    latitude: Number((baseLat + latOffset).toFixed(7)),
    longitude: Number((baseLng + lngOffset).toFixed(7)),
  };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");

  console.log(`Bulk set zone lat/lng ${dryRun ? "(dry-run)" : ""}`.trim());

  // We use information_schema + raw SQL so this script still works even if Prisma Client
  // hasn't been regenerated yet after adding Zone.city.
  let hasCityColumn = false;
  try {
    const rows = (await prisma.$queryRaw`
      SELECT COUNT(*) AS c
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = 'zones'
        AND column_name = 'city'
    `) as Array<{ c: any }>;
    const c = rows?.[0]?.c;
    hasCityColumn = Number(c ?? 0) > 0;
  } catch {
    hasCityColumn = false;
  }

  if (!hasCityColumn) {
    console.log("- zones.city column not found (run migrations/generate). Falling back to updating ALL zones with missing coords.");
    const zones = await prisma.zone.findMany({
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, latitude: true, longitude: true },
    });
    const missing = zones.filter((z) => z.latitude == null || z.longitude == null);
    console.log(`- All zones: ${missing.length}/${zones.length} missing coordinates`);
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.latitude != null && z.longitude != null) continue;
      const pt = spreadPoint(i, PRESETS[0].baseLat, PRESETS[0].baseLng);
      if (dryRun) {
        console.log(`  would set ${z.code} → (${pt.latitude}, ${pt.longitude})`);
        continue;
      }
      await prisma.zone.update({
        where: { id: z.id },
        data: { latitude: pt.latitude as any, longitude: pt.longitude as any },
      });
    }
    console.log("Done.");
    return;
  }

  for (const preset of PRESETS) {
    const zones = (await prisma.$queryRaw`
      SELECT id, code, name, latitude, longitude
      FROM zones
      WHERE LOWER(city) = LOWER(${preset.city})
      ORDER BY code ASC
    `) as Array<{ id: string; code: string; name: string; latitude: any; longitude: any }>;

    const missing = zones.filter((z) => z.latitude == null || z.longitude == null);
    console.log(`- ${preset.city}: ${missing.length}/${zones.length} missing coordinates`);

    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.latitude != null && z.longitude != null) continue; // do not overwrite real coords

      const pt = spreadPoint(i, preset.baseLat, preset.baseLng);
      if (dryRun) {
        console.log(`  would set ${z.code} → (${pt.latitude}, ${pt.longitude})`);
        continue;
      }
      await prisma.zone.update({
        where: { id: z.id },
        data: { latitude: pt.latitude as any, longitude: pt.longitude as any },
      });
    }
  }

  console.log("Done.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

