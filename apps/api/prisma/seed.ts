import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function parseOnlyArg(): string | null {
  const raw = process.argv.find((a) => a === "--only" || a.startsWith("--only="));
  if (!raw) return null;
  if (raw === "--only") {
    const idx = process.argv.indexOf(raw);
    const next = process.argv[idx + 1];
    return next ? next.trim().toLowerCase() : null;
  }
  const [, value] = raw.split("=", 2);
  return value ? value.trim().toLowerCase() : null;
}

const ONLY = parseOnlyArg();

const PERMISSIONS = [
  { code: "zones.read", name: "View zones", description: "View parking zones and pricing" },
  { code: "zones.manage", name: "Manage zones", description: "Create, update, delete zones" },
  { code: "sessions.read", name: "View sessions", description: "View parking sessions" },
  { code: "sessions.manage", name: "Manage sessions", description: "Start, end, update sessions" },
  { code: "violations.read", name: "View violations", description: "View violations" },
  { code: "violations.create", name: "Create violations", description: "Record violations" },
  { code: "users.read", name: "View users", description: "View users" },
  { code: "users.manage", name: "Manage users", description: "Create, update users and assign roles" },
  { code: "reports.read", name: "View reports", description: "View reports and analytics" },
] as const;

const ROLES = [
  {
    code: "ADMIN",
    name: "Administrator",
    description: "Full access to admin and enforcement",
    permissionCodes: [
      "zones.read", "zones.manage",
      "sessions.read", "sessions.manage",
      "violations.read", "violations.create",
      "users.read", "users.manage",
      "reports.read",
    ],
  },
  {
    code: "MARSHAL",
    name: "Marshal",
    description: "Enforcement and violation checks",
    permissionCodes: [
      "zones.read",
      "sessions.read",
      "violations.read", "violations.create",
    ],
  },
  {
    code: "MOTORIST",
    name: "Motorist",
    description: "Parking guidance and payment",
    permissionCodes: [
      "zones.read",
      "sessions.read", "sessions.manage",
    ],
  },
] as const;

const USERS = [
  { email: "admin@rlparking.local", password: "admin123", name: "Admin", roleCode: "ADMIN" },
  { email: "marshal@rlparking.local", password: "marshal123", name: "Marshal One", roleCode: "MARSHAL" },
  { email: "motorist@rlparking.local", password: "motorist123", name: "Motorist One", roleCode: "MOTORIST" },
] as const;

async function seedPermissions() {
  console.log("Seeding permissions...");
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      create: p,
      update: { name: p.name, description: p.description ?? undefined },
    });
  }
  console.log(`  → ${PERMISSIONS.length} permissions`);
}

async function seedRoles() {
  console.log("Seeding roles...");
  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { code: r.code },
      create: {
        code: r.code,
        name: r.name,
        description: r.description,
      },
      update: { name: r.name, description: r.description },
    });
    const permissions = await prisma.permission.findMany({
      where: { code: { in: [...r.permissionCodes] } },
    });
    for (const perm of permissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: perm.id },
        },
        create: { roleId: role.id, permissionId: perm.id },
        update: {},
      });
    }
    console.log(`  → Role ${r.code} with ${permissions.length} permissions`);
  }
}

async function seedUsers() {
  console.log("Seeding users...");
  for (const u of USERS) {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: u.roleCode } });
    const existing = await prisma.user.findUnique({ where: { email: u.email } });
    const hashed = await bcrypt.hash(u.password, 10);
    const city =
      u.roleCode === "MARSHAL" ? "Gweru" : u.roleCode === "MOTORIST" ? "Gweru" : null;
    if (existing) {
      await prisma.user.update({
        where: { email: u.email },
        data: { password: hashed, name: u.name, roleId: role.id, city },
      });
      console.log(`  → Updated user ${u.email}`);
    } else {
      await prisma.user.create({
        data: {
          email: u.email,
          password: hashed,
          name: u.name,
          roleId: role.id,
          city,
        },
      });
      console.log(`  → Created user ${u.email} (${u.roleCode}) | password: ${u.password}`);
    }
  }
}

async function seedZones() {
  const count = await prisma.zone.count();
  if (count > 0) {
    console.log(`Zones already seeded (${count}), skipping zone seed.`);
    return;
  }
  console.log("Seeding sample zones...");
  await prisma.zone.createMany({
    data: [
      { name: "Main Lot", code: "A1", city: "Gweru", ratePerMin: 0.5 as any, capacity: 100 },
      { name: "Mall East", code: "B2", city: "Bindura", ratePerMin: 0.75 as any, capacity: 60 },
      { name: "Street Parking", code: "S1", city: "Gweru", ratePerMin: 0.25 as any, capacity: 40 },
    ],
  });
  console.log("  → Created zones A1, B2, S1");
}

async function seedSessions() {
  const existing = await prisma.parkingSession.count();
  if (existing > 0) {
    console.log(`Parking sessions already present (${existing}), skipping dummy sessions.`);
    return;
  }
  console.log("Seeding dummy parking sessions...");
  const [admin, motorist] = await Promise.all([
    prisma.user.findUnique({ where: { email: "admin@rlparking.local" } }),
    prisma.user.findUnique({ where: { email: "motorist@rlparking.local" } }),
  ]);
  const zones = await prisma.zone.findMany({ take: 3, orderBy: { code: "asc" } });
  if (zones.length === 0) {
    console.log("  → No zones found, skipping sessions seed.");
    return;
  }
  const now = new Date();
  function minutesAgo(m: number) {
    return new Date(now.getTime() - m * 60 * 1000);
  }

  const [z1, z2, z3] = zones;

  await prisma.parkingSession.createMany({
    data: [
      {
        zoneId: z1.id,
        userId: motorist?.id ?? admin?.id ?? undefined,
        plateNumber: "ABC123",
        startedAt: minutesAgo(30),
        endedAt: null,
        paidMinutes: 60,
        amountPaidCents: 600,
        status: "ACTIVE" as any,
      },
      {
        zoneId: z1.id,
        userId: motorist?.id ?? admin?.id ?? undefined,
        plateNumber: "XYZ789",
        startedAt: minutesAgo(120),
        endedAt: minutesAgo(30),
        paidMinutes: 90,
        amountPaidCents: 900,
        status: "PAID" as any,
      },
      {
        zoneId: z2?.id ?? z1.id,
        userId: motorist?.id ?? admin?.id ?? undefined,
        plateNumber: "KLM456",
        startedAt: minutesAgo(90),
        endedAt: null,
        paidMinutes: 30,
        amountPaidCents: 300,
        status: "OVERDUE" as any,
      },
      {
        zoneId: z3?.id ?? z1.id,
        userId: motorist?.id ?? admin?.id ?? undefined,
        plateNumber: "VIOL001",
        startedAt: minutesAgo(180),
        endedAt: minutesAgo(100),
        paidMinutes: 30,
        amountPaidCents: 300,
        status: "VIOLATION" as any,
      },
    ],
  });
  console.log("  → Created 4 dummy parking sessions");
}

async function seedViolations() {
  const existing = await prisma.violation.count();
  if (existing > 0) {
    console.log(`Violations already present (${existing}), skipping dummy violations.`);
    return;
  }
  console.log("Seeding dummy violations...");
  const marshal = await prisma.user.findUnique({ where: { email: "marshal@rlparking.local" } });
  const sessions = await prisma.parkingSession.findMany({
    orderBy: { startedAt: "desc" },
    take: 4,
  });
  if (sessions.length === 0) {
    console.log("  → No sessions found, skipping violations seed.");
    return;
  }
  const [s1, s2, s3, s4] = sessions;
  await prisma.violation.createMany({
    data: [
      {
        sessionId: s1.id,
        reason: "No payment detected",
        status: "OPEN",
        notedBy: marshal?.id ?? null,
      },
      {
        sessionId: s2?.id ?? s1.id,
        reason: "Overstay beyond paid time",
        status: "ESCALATED",
        notedBy: marshal?.id ?? null,
      },
      {
        sessionId: s3?.id ?? s1.id,
        reason: "Invalid parking zone",
        status: "PAID",
        notedBy: null,
      },
      {
        sessionId: s4?.id ?? s1.id,
        reason: "Obstructing driveway",
        status: "OPEN",
        notedBy: marshal?.id ?? null,
      },
    ],
  });
  console.log("  → Created 4 dummy violations");
}

async function seedTransactions() {
  const existing = await prisma.transaction.count();
  if (existing > 0) {
    console.log(`Transactions already present (${existing}), skipping dummy transactions.`);
    return;
  }
  console.log("Seeding dummy transactions...");
  const sessions = await prisma.parkingSession.findMany({
    include: { zone: true },
    orderBy: { startedAt: "desc" },
    take: 10,
  });
  if (sessions.length === 0) {
    console.log("  → No sessions found, skipping transactions seed.");
    return;
  }
  const now = new Date();
  function minsAgo(m: number) {
    return new Date(now.getTime() - m * 60 * 1000);
  }
  const data: { sessionId: string; amountCents: number; status: string; gatewayRef: string | null; createdAt: Date }[] = [];
  for (let i = 0; i < sessions.length; i++) {
    const s = sessions[i];
    const amountCents = s.amountPaidCents ?? Math.round((s.paidMinutes || 30) * 10); // 10¢/min placeholder if no amount
    data.push({
      sessionId: s.id,
      amountCents,
      status: i === sessions.length - 1 ? "FAILED" : "SUCCESS",
      gatewayRef: i === sessions.length - 1 ? null : `pay_${s.id.slice(-8)}`,
      createdAt: minsAgo(15 + i * 10),
    });
  }
  await prisma.transaction.createMany({ data });
  console.log(`  → Created ${data.length} dummy transactions (tied to sessions/zones)`);
}

async function seedPlates() {
  // "Plates" in this system are vehicles. This seeds Vehicle rows so /api/plates has data.
  const existing = await prisma.vehicle.count();
  if (existing > 0) {
    console.log(`Vehicles already present (${existing}), skipping plates seed.`);
    return;
  }
  console.log("Seeding plates (vehicles)...");

  const motorist = await prisma.user.findUnique({ where: { email: "motorist@rlparking.local" } });

  const plates = [
    "ABC123",
    "XYZ789",
    "KLM456",
    "VIOL001",
    "TST100",
    "TST101",
    "TST102",
    "TST103",
    "TST104",
    "TST105",
  ];

  const makes = ["Toyota", "Honda", "Mazda", "Nissan", "Ford"];
  const models = ["Corolla", "Civic", "Demio", "Note", "Fiesta"];
  const colors = ["White", "Black", "Silver", "Blue", "Red"];
  const types = ["SEDAN", "SUV", "TRUCK", "BUS", "MOTORCYCLE"] as const;

  const data = plates.map((plate, i) => ({
    plateNumber: plate,
    make: makes[i % makes.length],
    model: models[i % models.length],
    color: colors[i % colors.length],
    year: 2015 + (i % 10),
    vehicleType: types[i % types.length],
    userId: motorist?.id ?? null,
  }));

  await prisma.vehicle.createMany({ data });
  console.log(`  → Created ${data.length} vehicles`);
}

async function main() {
  if (ONLY === "plates" || ONLY === "vehicles") {
    await seedPlates();
    console.log("Seed completed (plates only).");
    return;
  }

  await seedPermissions();
  await seedRoles();
  await seedUsers();
  await seedZones();
  await seedSessions();
  await seedViolations();
  await seedTransactions();

  // Import and run occupancy snapshots seeding
  const { seedOccupancySnapshots } = await import("./seed-occupancy-snapshots");
  await seedOccupancySnapshots();

  console.log("Seed completed.");
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
