-- CreateEnum
CREATE TYPE "DeliveryGeometryStatus" AS ENUM ('DRAFT_UNVERIFIED', 'VERIFIED');

-- CreateEnum
CREATE TYPE "DeliveryRateVersionStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "delivery_zones" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT,
    "geometry" JSONB NOT NULL,
    "geometryVersion" INTEGER NOT NULL DEFAULT 1,
    "geometryStatus" "DeliveryGeometryStatus" NOT NULL DEFAULT 'DRAFT_UNVERIFIED',
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_zones_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "delivery_rate_versions" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'MZN',
    "status" "DeliveryRateVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "validFrom" TIMESTAMP(3),
    "validUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_rate_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_rates" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "originZoneCode" TEXT NOT NULL,
    "destinationZoneCode" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "delivery_zones_slug_key" ON "delivery_zones"("slug");

-- CreateIndex
CREATE INDEX "delivery_zones_isActive_idx" ON "delivery_zones"("isActive");

-- CreateIndex
CREATE INDEX "delivery_zones_geometryStatus_idx" ON "delivery_zones"("geometryStatus");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_rate_versions_version_key" ON "delivery_rate_versions"("version");

-- CreateIndex
CREATE INDEX "delivery_rate_versions_status_idx" ON "delivery_rate_versions"("status");

-- CreateIndex
CREATE INDEX "delivery_rates_originZoneCode_idx" ON "delivery_rates"("originZoneCode");

-- CreateIndex
CREATE INDEX "delivery_rates_destinationZoneCode_idx" ON "delivery_rates"("destinationZoneCode");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_rates_versionId_originZoneCode_destinationZoneCode_key" ON "delivery_rates"("versionId", "originZoneCode", "destinationZoneCode");

-- AddForeignKey
ALTER TABLE "delivery_rates" ADD CONSTRAINT "delivery_rates_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "delivery_rate_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_rates" ADD CONSTRAINT "delivery_rates_originZoneCode_fkey" FOREIGN KEY ("originZoneCode") REFERENCES "delivery_zones"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_rates" ADD CONSTRAINT "delivery_rates_destinationZoneCode_fkey" FOREIGN KEY ("destinationZoneCode") REFERENCES "delivery_zones"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
