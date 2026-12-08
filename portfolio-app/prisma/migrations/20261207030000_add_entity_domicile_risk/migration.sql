-- AlterTable
ALTER TABLE "Portfolio" ADD COLUMN "entity" TEXT;

-- AlterTable
ALTER TABLE "Holding" ADD COLUMN "entity" TEXT;
ALTER TABLE "Holding" ADD COLUMN "domicile" TEXT;
ALTER TABLE "Holding" ADD COLUMN "riskLevel" INTEGER;
