import "dotenv/config";

import assert from "node:assert/strict";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

import {
  PrismaClient
} from "../src/generated/prisma/client.js";

import {
  PrismaDeliveryRepository
} from "../src/modules/delivery/delivery.repository.js";

import {
  loadDeliveryData
} from "../src/modules/delivery/delivery.data.js";

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not defined.");
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  const repository = new PrismaDeliveryRepository(
    prisma
  );

  try {
    const dataset = loadDeliveryData();

    console.log("\nVerifying delivery persistence...\n");

    const zones = await repository.listZones();

    assert.equal(zones.length, 12);

    for (const zone of zones) {
      assert.equal(zone.isActive, false);

      assert.equal(
        zone.geometryStatus,
        "DRAFT_UNVERIFIED"
      );

      const expected = dataset.zones.features.find(
        (feature) =>
          feature.properties.code === zone.code
      );

      assert.ok(expected);

      assert.equal(
        zone.name,
        expected.properties.name
      );

      assert.deepEqual(
        zone.geometry,
        expected.geometry
      );

      assert.equal(zone.geometryVersion, 1);

      const stored = await repository.findZoneByCode(
        zone.code
      );

      assert.deepEqual(stored, zone);

      console.log(`OK Zone: ${zone.code} - ${zone.name}`);
    }

    const missingZone =
      await repository.findZoneByCode("Z99");

    assert.equal(missingZone, null);

    const version =
      await prisma.deliveryRateVersion.findUniqueOrThrow({
        where: { version: 1 }
      });

    assert.equal(version.status, "DRAFT");
    assert.equal(version.currency, "MZN");

    const activeVersions =
      await repository.listActiveRateVersions(
        new Date()
      );

    assert.equal(activeVersions.length, 0);

    console.log("\nOK Rate version: V1 (DRAFT)");
    console.log("OK Active rate versions: 0\n");

    const rates = await repository.listRates(
      version.id,
      "Z01"
    );

    assert.equal(rates.length, 12);

    for (const expected of dataset.rates.rates) {
      const rate = await repository.findRate(
        version.id,
        "Z01",
        expected.zoneCode
      );

      assert.ok(rate);

      assert.equal(
        rate.amount,
        expected.amount.toFixed(2)
      );

      assert.equal(
        rate.originZoneCode,
        "Z01"
      );

      assert.equal(
        rate.destinationZoneCode,
        expected.zoneCode
      );

      assert.deepEqual(
        rates.find(
          (item) =>
            item.destinationZoneCode === expected.zoneCode
        ),
        rate
      );

      console.log(
        `OK Rate: Z01 -> ${expected.zoneCode}: ` +
        `${rate.amount} MZN`
      );
    }

    const missingRate = await repository.findRate(
      version.id,
      "Z01",
      "Z99"
    );

    assert.equal(missingRate, null);

    const totalRates =
      await prisma.deliveryRate.count({
        where: {
          versionId: version.id
        }
      });

    assert.equal(totalRates, 12);

    console.log("\nDelivery persistence verified.");
    console.log("Zones: 12");
    console.log("Rates: 12");
    console.log("Active zones: 0");
    console.log("Active rate versions: 0");
    console.log("Database writes: 0");
  } finally {
    try {
      await prisma.$disconnect();
    } finally {
      await pool.end();
    }
  }
}

main().catch((error) => {
  console.error(
    "Delivery persistence verification failed:",
    error
  );

  process.exitCode = 1;
});
