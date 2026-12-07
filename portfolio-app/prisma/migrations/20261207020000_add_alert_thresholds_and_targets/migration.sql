-- AlterTable
ALTER TABLE "Portfolio" ADD COLUMN "alertConfig" TEXT;

-- AlterTable
ALTER TABLE "Holding" ADD COLUMN "targetBuyPrice" REAL;
ALTER TABLE "Holding" ADD COLUMN "targetSellPrice" REAL;
