/*
  Warnings:

  - A unique constraint covering the columns `[reset_token]` on the table `users` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE `parking_sessions` ADD COLUMN `user_id` VARCHAR(191) NULL,
    ADD COLUMN `vehicle_id` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `phone` VARCHAR(20) NULL,
    ADD COLUMN `reset_token` VARCHAR(191) NULL,
    ADD COLUMN `reset_token_expires_at` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `violations` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN';

-- AlterTable
ALTER TABLE `zones` ADD COLUMN `availability_override` VARCHAR(20) NULL,
    ADD COLUMN `enabled` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `peak_multiplier` DECIMAL(5, 2) NULL;

-- CreateTable
CREATE TABLE `vehicles` (
    `id` VARCHAR(191) NOT NULL,
    `user_id` VARCHAR(191) NOT NULL,
    `plate_number` VARCHAR(191) NOT NULL,
    `vehicle_type` ENUM('SEDAN', 'SUV', 'TRUCK', 'BUS', 'MOTORCYCLE') NOT NULL,
    `make` VARCHAR(191) NOT NULL,
    `model` VARCHAR(191) NOT NULL,
    `color` VARCHAR(191) NOT NULL,
    `year` INTEGER NULL,
    `compliance_score` INTEGER NOT NULL DEFAULT 100,
    `risk_level` ENUM('LOW', 'MEDIUM', 'HIGH') NOT NULL DEFAULT 'LOW',
    `average_parking_duration` INTEGER NULL,
    `overstay_frequency` DOUBLE NULL DEFAULT 0,
    `payment_reliability` DOUBLE NULL DEFAULT 100,
    `repeat_offender_flag` BOOLEAN NOT NULL DEFAULT false,
    `total_revenue_cents` INTEGER NOT NULL DEFAULT 0,
    `outstanding_balance_cents` INTEGER NOT NULL DEFAULT 0,
    `total_fines_cents` INTEGER NOT NULL DEFAULT 0,
    `last_payment_at` DATETIME(3) NULL,
    `device_last_used` VARCHAR(100) NULL,
    `last_login_at` DATETIME(3) NULL,
    `favorite_zone_id` VARCHAR(191) NULL,
    `plate_recognition_image` VARCHAR(500) NULL,
    `insurance_verified` BOOLEAN NOT NULL DEFAULT false,
    `pricing_tier` VARCHAR(50) NULL,
    `corporate_fleet_id` VARCHAR(100) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `vehicles_plate_number_key`(`plate_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` VARCHAR(191) NOT NULL,
    `action` VARCHAR(100) NOT NULL,
    `entity_type` VARCHAR(50) NULL,
    `entity_id` VARCHAR(100) NULL,
    `user_id` VARCHAR(100) NULL,
    `details` TEXT NULL,
    `ip` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_config` (
    `id` VARCHAR(191) NOT NULL,
    `key` VARCHAR(100) NOT NULL,
    `value` TEXT NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `system_config_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `transactions` (
    `id` VARCHAR(191) NOT NULL,
    `session_id` VARCHAR(191) NOT NULL,
    `amount_cents` INTEGER NOT NULL,
    `status` VARCHAR(20) NOT NULL,
    `gateway_ref` VARCHAR(200) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `api_keys` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `key_prefix` VARCHAR(20) NOT NULL,
    `key_hash` VARCHAR(255) NOT NULL,
    `last_used_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `occupancy_snapshots` (
    `id` VARCHAR(191) NOT NULL,
    `zone_id` VARCHAR(100) NOT NULL,
    `occupied` INTEGER NOT NULL,
    `recorded_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `webhook_logs` (
    `id` VARCHAR(191) NOT NULL,
    `source` VARCHAR(50) NOT NULL,
    `event` VARCHAR(100) NOT NULL,
    `payload` TEXT NULL,
    `status` VARCHAR(20) NOT NULL,
    `response` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `users_reset_token_key` ON `users`(`reset_token`);

-- AddForeignKey
ALTER TABLE `vehicles` ADD CONSTRAINT `vehicles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `vehicles` ADD CONSTRAINT `vehicles_favorite_zone_id_fkey` FOREIGN KEY (`favorite_zone_id`) REFERENCES `zones`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `parking_sessions` ADD CONSTRAINT `parking_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `parking_sessions` ADD CONSTRAINT `parking_sessions_vehicle_id_fkey` FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `parking_sessions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
