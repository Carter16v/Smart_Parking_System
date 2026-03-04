import { PrismaClient, VehicleType, RiskLevel } from '@prisma/client';

const prisma = new PrismaClient();

const vehicleMakes = [
  'Toyota', 'Honda', 'Nissan', 'Ford', 'Chevrolet', 'BMW', 
  'Mercedes-Benz', 'Audi', 'Volkswagen', 'Hyundai', 'Kia', 'Mazda'
];

const vehicleModels: Record<string, string[]> = {
  'Toyota': ['Corolla', 'Camry', 'RAV4', 'Highlander', 'Prius'],
  'Honda': ['Civic', 'Accord', 'CR-V', 'Pilot', 'Fit'],
  'Nissan': ['Sentra', 'Altima', 'Rogue', 'Pathfinder', 'Leaf'],
  'Ford': ['Focus', 'Fusion', 'Escape', 'Explorer', 'F-150'],
  'Chevrolet': ['Cruze', 'Malibu', 'Equinox', 'Traverse', 'Silverado'],
  'BMW': ['3 Series', '5 Series', 'X3', 'X5', '7 Series'],
  'Mercedes-Benz': ['C-Class', 'E-Class', 'GLC', 'GLE', 'S-Class'],
  'Audi': ['A4', 'A6', 'Q5', 'Q7', 'A8'],
  'Volkswagen': ['Jetta', 'Passat', 'Tiguan', 'Atlas', 'Golf'],
  'Hyundai': ['Elantra', 'Sonata', 'Tucson', 'Santa Fe', 'Accent'],
  'Kia': ['Forte', 'Optima', 'Sportage', 'Sorento', 'Rio'],
  'Mazda': ['Mazda3', 'Mazda6', 'CX-5', 'CX-9', 'MX-5']
};

const vehicleColors = [
  'White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 
  'Green', 'Brown', 'Beige', 'Gold', 'Orange', 'Purple'
];

const firstNames = [
  'James', 'Mary', 'John', 'Patricia', 'Robert', 'Jennifer',
  'Michael', 'Linda', 'William', 'Elizabeth', 'David', 'Barbara',
  'Richard', 'Susan', 'Joseph', 'Jessica', 'Thomas', 'Sarah',
  'Charles', 'Karen', 'Christopher', 'Nancy', 'Daniel', 'Lisa'
];

const lastNames = [
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia',
  'Miller', 'Davis', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez',
  'Gonzalez', 'Wilson', 'Anderson', 'Thomas', 'Taylor', 'Moore',
  'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson', 'White'
];

function generatePlateNumber(): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';
  
  // Generate different formats
  const formats = [
    () => `${letters[Math.floor(Math.random() * 26)]}${letters[Math.floor(Math.random() * 26)]}-${numbers[Math.floor(Math.random() * 10)]}${numbers[Math.floor(Math.random() * 10)]}${numbers[Math.floor(Math.random() * 10)]}${numbers[Math.floor(Math.random() * 10)]}`,
    () => `${numbers[Math.floor(Math.random() * 10)]}${numbers[Math.floor(Math.random() * 10)]}${numbers[Math.floor(Math.random() * 10)]}-${letters[Math.floor(Math.random() * 26)]}${letters[Math.floor(Math.random() * 26)]}${letters[Math.floor(Math.random() * 26)]}`,
    () => `${letters[Math.floor(Math.random() * 26)]}${numbers[Math.floor(Math.random() * 10)]}${numbers[Math.floor(Math.random() * 10)]}-${letters[Math.floor(Math.random() * 26)]}${letters[Math.floor(Math.random() * 26)]}${numbers[Math.floor(Math.random() * 10)]}${numbers[Math.floor(Math.random() * 10)]}`
  ];
  
  return formats[Math.floor(Math.random() * formats.length)]();
}

function generatePhoneNumber(): string {
  const areaCode = Math.floor(Math.random() * 900) + 100;
  const exchange = Math.floor(Math.random() * 900) + 100;
  const number = Math.floor(Math.random() * 9000) + 1000;
  return `${areaCode}-${exchange}-${number}`;
}

function generateEmail(firstName: string, lastName: string): string {
  const domains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com'];
  const domain = domains[Math.floor(Math.random() * domains.length)];
  const randomNum = Math.floor(Math.random() * 999);
  return `${firstName.toLowerCase()}.${lastName.toLowerCase()}${randomNum}@${domain}`;
}

function calculateRiskLevel(complianceScore: number): RiskLevel {
  if (complianceScore >= 80) return RiskLevel.LOW;
  if (complianceScore >= 60) return RiskLevel.MEDIUM;
  return RiskLevel.HIGH;
}

async function seedVehicles() {
  console.log('🚗 Seeding vehicles with dummy data...');
  
  // Get existing users and zones
  const users = await prisma.user.findMany();
  const zones = await prisma.zone.findMany();
  
  if (users.length === 0 || zones.length === 0) {
    console.log('❌ No users or zones found. Please run the main seed first.');
    return;
  }
  
  // Get existing plates from parking sessions
  const existingSessions = await prisma.parkingSession.findMany({
    select: { plateNumber: true }
  });
  
  const existingPlates = [...new Set(existingSessions.map(s => s.plateNumber))];
  
  // Create vehicles for existing plates
  for (const plateNumber of existingPlates) {
    const make = vehicleMakes[Math.floor(Math.random() * vehicleMakes.length)];
    const models = vehicleModels[make];
    const model = models[Math.floor(Math.random() * models.length)];
    const color = vehicleColors[Math.floor(Math.random() * vehicleColors.length)];
    const year = Math.floor(Math.random() * 15) + 2008; // 2008-2023
    const vehicleType = Math.random() < 0.7 ? VehicleType.SEDAN : 
                       Math.random() < 0.5 ? VehicleType.SUV : 
                       Math.random() < 0.5 ? VehicleType.TRUCK : 
                       Math.random() < 0.5 ? VehicleType.BUS : VehicleType.MOTORCYCLE;
    
    // Generate compliance metrics
    const complianceScore = Math.floor(Math.random() * 40) + 60; // 60-100
    const riskLevel = calculateRiskLevel(complianceScore);
    const averageParkingDuration = Math.floor(Math.random() * 180) + 30; // 30-210 minutes
    const overstayFrequency = Math.random() * 0.3; // 0-30%
    const paymentReliability = Math.random() * 0.3 + 0.7; // 70-100%
    const repeatOffenderFlag = complianceScore < 70 && Math.random() < 0.6;
    
    // Generate financial data
    const totalRevenueCents = Math.floor(Math.random() * 50000) + 5000; // $50-$500
    const outstandingBalanceCents = Math.random() < 0.3 ? Math.floor(Math.random() * 10000) : 0; // 30% chance of debt
    const totalFinesCents = Math.random() < 0.4 ? Math.floor(Math.random() * 15000) : 0; // 40% chance of fines
    
    // Create or get user
    const randomUser = users[Math.floor(Math.random() * users.length)];
    
    // Create vehicle
    await prisma.vehicle.create({
      data: {
        userId: randomUser.id,
        plateNumber,
        vehicleType,
        make,
        model,
        color,
        year,
        complianceScore,
        riskLevel,
        averageParkingDuration,
        overstayFrequency,
        paymentReliability,
        repeatOffenderFlag,
        totalRevenueCents,
        outstandingBalanceCents,
        totalFinesCents,
        lastPaymentAt: Math.random() < 0.8 ? new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000) : null,
        deviceLastUsed: `device_${Math.random().toString(36).substring(7)}`,
        lastLoginAt: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000),
        favoriteZoneId: zones[Math.floor(Math.random() * zones.length)].id,
        plateRecognitionImage: Math.random() < 0.3 ? `https://example.com/plates/${plateNumber}.jpg` : null,
        insuranceVerified: Math.random() < 0.7,
        pricingTier: Math.random() < 0.6 ? 'STANDARD' : Math.random() < 0.8 ? 'PREMIUM' : 'VIP',
        corporateFleetId: Math.random() < 0.2 ? `fleet_${Math.random().toString(36).substring(7)}` : null,
      }
    });
  }
  
  // Create additional vehicles for more comprehensive data
  const additionalVehicles = 20;
  for (let i = 0; i < additionalVehicles; i++) {
    const firstName = firstNames[Math.floor(Math.random() * firstNames.length)];
    const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
    const email = generateEmail(firstName, lastName);
    const phone = generatePhoneNumber();
    const plateNumber = generatePlateNumber();
    
    const make = vehicleMakes[Math.floor(Math.random() * vehicleMakes.length)];
    const models = vehicleModels[make];
    const model = models[Math.floor(Math.random() * models.length)];
    const color = vehicleColors[Math.floor(Math.random() * vehicleColors.length)];
    const year = Math.floor(Math.random() * 15) + 2008;
    const vehicleType = Math.random() < 0.6 ? VehicleType.SEDAN : 
                       Math.random() < 0.5 ? VehicleType.SUV : 
                       Math.random() < 0.5 ? VehicleType.TRUCK : 
                       Math.random() < 0.5 ? VehicleType.BUS : VehicleType.MOTORCYCLE;
    
    const complianceScore = Math.floor(Math.random() * 40) + 60;
    const riskLevel = calculateRiskLevel(complianceScore);
    const averageParkingDuration = Math.floor(Math.random() * 180) + 30;
    const overstayFrequency = Math.random() * 0.3;
    const paymentReliability = Math.random() * 0.3 + 0.7;
    const repeatOffenderFlag = complianceScore < 70 && Math.random() < 0.6;
    
    const totalRevenueCents = Math.floor(Math.random() * 50000) + 5000;
    const outstandingBalanceCents = Math.random() < 0.3 ? Math.floor(Math.random() * 10000) : 0;
    const totalFinesCents = Math.random() < 0.4 ? Math.floor(Math.random() * 15000) : 0;
    
    // Create new user for this vehicle
    const motoristRole = await prisma.role.findFirst({ where: { code: 'MOTORIST' } });
    const newUser = await prisma.user.create({
      data: {
        email,
        password: 'password123', // In production, this should be hashed
        name: `${firstName} ${lastName}`,
        phone,
        roleId: motoristRole?.id || users[0].id,
        suspended: Math.random() < 0.05, // 5% chance of being suspended
      }
    });
    
    await prisma.vehicle.create({
      data: {
        userId: newUser.id,
        plateNumber,
        vehicleType,
        make,
        model,
        color,
        year,
        complianceScore,
        riskLevel,
        averageParkingDuration,
        overstayFrequency,
        paymentReliability,
        repeatOffenderFlag,
        totalRevenueCents,
        outstandingBalanceCents,
        totalFinesCents,
        lastPaymentAt: Math.random() < 0.8 ? new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000) : null,
        deviceLastUsed: `device_${Math.random().toString(36).substring(7)}`,
        lastLoginAt: new Date(Date.now() - Math.random() * 7 * 24 * 60 * 60 * 1000),
        favoriteZoneId: zones[Math.floor(Math.random() * zones.length)].id,
        plateRecognitionImage: Math.random() < 0.3 ? `https://example.com/plates/${plateNumber}.jpg` : null,
        insuranceVerified: Math.random() < 0.7,
        pricingTier: Math.random() < 0.6 ? 'STANDARD' : Math.random() < 0.8 ? 'PREMIUM' : 'VIP',
        corporateFleetId: Math.random() < 0.2 ? `fleet_${Math.random().toString(36).substring(7)}` : null,
      }
    });
  }
  
  console.log('✅ Vehicle seeding completed!');
  
  // Print summary
  const vehicleCount = await prisma.vehicle.count();
  const highRiskVehicles = await prisma.vehicle.count({ where: { riskLevel: RiskLevel.HIGH } });
  const repeatOffenders = await prisma.vehicle.count({ where: { repeatOffenderFlag: true } });
  const totalRevenue = await prisma.vehicle.aggregate({ _sum: { totalRevenueCents: true } });
  const totalFines = await prisma.vehicle.aggregate({ _sum: { totalFinesCents: true } });
  
  console.log('\n📊 Vehicle Database Summary:');
  console.log(`   Total Vehicles: ${vehicleCount}`);
  console.log(`   High Risk Vehicles: ${highRiskVehicles}`);
  console.log(`   Repeat Offenders: ${repeatOffenders}`);
  console.log(`   Total Revenue: $${(totalRevenue._sum.totalRevenueCents || 0) / 100}`);
  console.log(`   Total Fines: $${(totalFines._sum.totalFinesCents || 0) / 100}`);
}

async function main() {
  try {
    await seedVehicles();
  } catch (error) {
    console.error('❌ Error seeding vehicles:', error);
    throw error;
  }
}

// Run the seed function
main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

export { seedVehicles };
