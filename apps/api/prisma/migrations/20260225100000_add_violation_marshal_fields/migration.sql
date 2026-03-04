-- AlterTable
ALTER TABLE `violations` ADD COLUMN `violation_type` VARCHAR(40) NULL,
    ADD COLUMN `fine_amount_cents` INTEGER NULL,
    ADD COLUMN `notes` TEXT NULL,
    ADD COLUMN `photo_url` VARCHAR(500) NULL,
    ADD COLUMN `latitude` DECIMAL(10, 7) NULL,
    ADD COLUMN `longitude` DECIMAL(10, 7) NULL,
    ADD COLUMN `device_id` VARCHAR(100) NULL;
