-- AlterTable
ALTER TABLE `users`
ADD COLUMN `wallet_balance_cents` INTEGER NOT NULL DEFAULT 0;
