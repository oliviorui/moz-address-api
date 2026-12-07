import "dotenv/config";

import assert from "node:assert/strict";

import {
  prisma,
  closeDatabase
} from "../src/lib/prisma.js";

import {
  loadDeliveryData,
  deliveryGeometrySchema
} from "../src/modules/delivery/delivery.data.js";

import {
  PrismaDeliveryRepository
} from "../src/modules/delivery/delivery.repository.js";

async function main() {
  const dataset = loadDeliveryData();

  const repository = new PrismaDeliveryRepository(
    prisma
  );

  console.log("\nVerifying delivery activation...\n");

  const zones = await repository.listZones();

  assert.equal(zones.length, 12);

  for (const expected of dataset.zones.features) {
    const stored = zones.find(
      (zone) =>
        zone.code === expected.properties.code
    );

    assert.ok(stored);

    assert.equal(stored.isActive, true);
    assert.equal(stored.geometryStatus, "VERIFIED");
    assert.equal(stored.name, expected.properties.name);

    assert.ok(stored.geometryVersion >= 1);

    assert.deepEqual(
      deliveryGeometrySchema.parse(stored.geometry),
      expected.geometry
    );

    console.log(
      `OK ${stored.code} - ${stored.name} ` +
      `(geometry V${stored.geometryVersion})`
    );
  }

  const versions =
    await repository.listActiveRateVersions(
      new Date()
    );

  assert.equal(versions.length, 1);

  const version = versions[0]!;

  assert.equal(version.version, 1);
  assert.equal(version.currency, "MZN");
  assert.equal(version.status, "ACTIVE");

  assert.ok(version.validFrom);
  assert.equal(version.validUntil, null);

  const rates = await repository.listRates(
    version.id,
    "Z01"
  );

  assert.equal(rates.length, 12);

  for (const expected of dataset.rates.rates) {
    const stored = rates.find(
      (rate) =>
        rate.destinationZoneCode === expected.zoneCode
    );

    assert.ok(stored);

    assert.equal(stored.originZoneCode, "Z01");

    assert.equal(
      stored.amount,
      expected.amount.toFixed(2)
    );

    console.log(
      `OK Z01 -> ${expected.zoneCode}: ` +
      `${stored.amount} MZN`
    );
  }

  assert.equal(
    await prisma.deliveryRate.count({
      where: {
        versionId: version.id
      }
    }),
    12
  );

  assert.equal(
    await prisma.deliveryRateVersion.count({
      where: {
        status: "ACTIVE"
      }
    }),
    1
  );

  console.log("\nDelivery activation verified.");
  console.log("Active zones: 12");
  console.log("Verified geometries: 12");
  console.log("Active rate versions: 1");
  console.log("Rates: 12");
  console.log("Currency: MZN");
  console.log("Database writes: 0");
}

main()
  .catch((error: unknown) => {
    console.error(
      "Delivery activation verification failed:",
      error instanceof Error
        ? error.message
        : "Unknown error"
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
