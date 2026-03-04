-- CreateTable
CREATE TABLE `banner_ads` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(120) NULL,
    `image_url` VARCHAR(500) NOT NULL,
    `target_url` VARCHAR(500) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `display_order` INTEGER NOT NULL DEFAULT 0,
    `starts_at` DATETIME(3) NULL,
    `ends_at` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
