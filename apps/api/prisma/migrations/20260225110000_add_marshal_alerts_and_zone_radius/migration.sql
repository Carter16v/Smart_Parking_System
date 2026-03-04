-- AlterTable
ALTER TABLE `zones` ADD COLUMN `radius_meters` INTEGER NULL DEFAULT 500;

-- CreateTable
CREATE TABLE `marshal_alerts` (
    `id` VARCHAR(191) NOT NULL,
    `type` VARCHAR(40) NOT NULL,
    `user_id` VARCHAR(100) NULL,
    `zone_id` VARCHAR(100) NULL,
    `entity_type` VARCHAR(50) NULL,
    `entity_id` VARCHAR(100) NULL,
    `title` VARCHAR(200) NOT NULL,
    `details` TEXT NULL,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
