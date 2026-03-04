import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function seedOccupancySnapshots() {
  const count = await prisma.occupancySnapshot.count();
  if (count > 0) {
    console.log(`Occupancy snapshots already seeded (${count}), skipping occupancy snapshot seed.`);
    return;
  }

  console.log("Seeding occupancy snapshots...");
  
  // Get existing zones
  const zones = await prisma.zone.findMany({ orderBy: { code: "asc" } });
  if (zones.length === 0) {
    console.log("  → No zones found, skipping occupancy snapshot seed.");
    return;
  }

  // Generate occupancy snapshots for the last 7 days
  const snapshots = [];
  const now = new Date();
  
  for (const zone of zones) {
    // Generate snapshots for each hour over the last 7 days
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      for (let hour = 0; hour < 24; hour++) {
        const snapshotTime = new Date(now);
        snapshotTime.setDate(snapshotTime.getDate() - dayOffset);
        snapshotTime.setHours(hour, 0, 0, 0);
        
        // Generate realistic occupancy patterns
        let occupied = 0;
        const capacity = zone.capacity;
        
        // Peak hours: 8-10 AM and 4-6 PM have higher occupancy
        if ((hour >= 8 && hour <= 10) || (hour >= 16 && hour <= 18)) {
          // Peak hours: 60-90% occupancy
          occupied = Math.floor(capacity * (0.6 + Math.random() * 0.3));
        } else if (hour >= 11 && hour <= 15) {
          // Midday: 40-70% occupancy
          occupied = Math.floor(capacity * (0.4 + Math.random() * 0.3));
        } else if (hour >= 19 && hour <= 22) {
          // Evening: 30-60% occupancy
          occupied = Math.floor(capacity * (0.3 + Math.random() * 0.3));
        } else {
          // Night/early morning: 5-25% occupancy
          occupied = Math.floor(capacity * (0.05 + Math.random() * 0.2));
        }
        
        // Weekend patterns (slightly lower occupancy)
        const dayOfWeek = snapshotTime.getDay();
        if (dayOfWeek === 0 || dayOfWeek === 6) { // Saturday or Sunday
          occupied = Math.floor(occupied * 0.7); // 30% lower on weekends
        }
        
        // Ensure occupied doesn't exceed capacity
        occupied = Math.min(occupied, capacity);
        
        // Add some randomness to avoid perfect patterns
        if (Math.random() > 0.8) {
          occupied = Math.max(0, occupied + Math.floor(Math.random() * 10) - 5);
        }
        
        snapshots.push({
          id: `snapshot-${zone.code}-${dayOffset}-${hour}`,
          zoneId: zone.id,
          occupied,
          recordedAt: snapshotTime,
        });
      }
    }
  }
  
  // Sort by recordedAt (newest first) and create in batches
  snapshots.sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime());
  
  // Create snapshots in batches of 100 to avoid potential issues
  const batchSize = 100;
  for (let i = 0; i < snapshots.length; i += batchSize) {
    const batch = snapshots.slice(i, i + batchSize);
    await prisma.occupancySnapshot.createMany({
      data: batch.map(s => ({
        zoneId: s.zoneId,
        occupied: s.occupied,
        recordedAt: s.recordedAt,
      })),
      skipDuplicates: true,
    });
  }
  
  console.log(`  → Created ${snapshots.length} occupancy snapshots for zones: ${zones.map(z => z.code).join(", ")}`);
  console.log(`  → Time range: ${snapshots[snapshots.length - 1].recordedAt.toLocaleDateString()} to ${snapshots[0].recordedAt.toLocaleDateString()}`);
}

async function main() {
  try {
    await seedOccupancySnapshots();
    console.log("✅ Occupancy snapshots seeding completed successfully!");
  } catch (error) {
    console.error("❌ Error seeding occupancy snapshots:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main();
}
