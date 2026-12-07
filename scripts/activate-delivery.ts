import "dotenv/config";

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

import { area } from "@turf/area";
import { intersect } from "@turf/intersect";
import { booleanValid } from "@turf/boolean-valid";
import { feature, featureCollection } from "@turf/helpers";

import {
  prisma,
  closeDatabase
} from "../src/lib/prisma.js";

import {
  loadDeliveryData,
  deliveryGeometrySchema
} from "../src/modules/delivery/delivery.data.js";

const APPLY = process.argv.includes("--apply");

const GEOGRAPHY_APPROVED = process.argv.includes(
  "--approve-geography"
);

const CONFIRM_PRODUCTION = process.argv.includes(
  "--confirm-production"
);

const MAX_TOTAL_OVERLAP_M2 = 0.01;

const EXPECTED_RATES: Record<string, number> = {
  Z01: 100,
  Z02: 200,
  Z03: 250,
  Z04: 250,
  Z05: 350,
  Z06: 300,
  Z07: 400,
  Z08: 200,
  Z09: 200,
  Z10: 250,
  Z11: 400,
  Z12: 300
};

async function main() {
  const allowedArguments = new Set([
    "--apply",
    "--approve-geography",
    "--confirm-production"
  ]);

  for (const argument of process.argv.slice(2)) {
    assert.ok(
      allowedArguments.has(argument),
      `Unknown argument: ${argument}`
    );
  }

  if (APPLY) {
    assert.ok(
      GEOGRAPHY_APPROVED,
      "Geographic approval is required."
    );

    assert.ok(
      CONFIRM_PRODUCTION,
      "Production confirmation is required."
    );
  }

  const dataset = loadDeliveryData();

  const datasetHash = createHash("sha256")
    .update(JSON.stringify(dataset))
    .digest("hex");

  console.log("\nDelivery activation");
  console.log(`Mode: ${APPLY ? "APPLY" : "DRY-RUN"}`);
  console.log(`Dataset SHA256: ${datasetHash}\n`);

  // Validate the approved commercial rates.
  for (const rate of dataset.rates.rates) {
    assert.equal(
      rate.amount,
      EXPECTED_RATES[rate.zoneCode],
      `Unexpected approved rate for ${rate.zoneCode}.`
    );
  }

  // Validate geographic integrity.
  const features = dataset.zones.features.map(
    (zone) => feature(zone.geometry, zone.properties)
  );

  for (const zone of features) {
    assert.ok(
      booleanValid(zone),
      `Invalid geometry: ${zone.properties.code}`
    );

    const zoneArea = area(zone);

    assert.ok(
      Number.isFinite(zoneArea) && zoneArea > 0,
      `Invalid area: ${zone.properties.code}`
    );
  }

  let totalOverlap = 0;

  for (let i = 0; i < features.length; i++) {
    for (let j = i + 1; j < features.length; j++) {
      const intersection = intersect(
        featureCollection([
          features[i]!,
          features[j]!
        ])
      );

      if (!intersection) {
        continue;
      }

      const overlapArea = area(intersection);

      assert.ok(
        Number.isFinite(overlapArea) &&
          overlapArea >= 0,
        "Invalid overlap area."
      );

      totalOverlap += overlapArea;
    }
  }

  console.log(
    `Total overlap: ${totalOverlap.toFixed(10)} m²`
  );

  assert.ok(
    totalOverlap <= MAX_TOTAL_OVERLAP_M2,
    "Delivery zone overlap exceeds tolerance."
  );

  const result = await prisma.$transaction(
    async (tx) => {
      const zones = await tx.deliveryZone.findMany({
        orderBy: { code: "asc" }
      });

      const versions =
        await tx.deliveryRateVersion.findMany({
          orderBy: { version: "asc" }
        });

      const version = versions.find(
        (item) => item.version === 1
      );

      assert.equal(zones.length, 12);
      assert.ok(version, "Rate version V1 not found.");

      assert.equal(version.status, "DRAFT");
      assert.equal(version.currency, "MZN");
      assert.equal(version.validFrom, null);
      assert.equal(version.validUntil, null);

      assert.equal(
        versions.filter(
          (item) => item.status === "ACTIVE"
        ).length,
        0,
        "An active rate version already exists."
      );

      const rates = await tx.deliveryRate.findMany({
        where: { versionId: version.id },
        orderBy: { destinationZoneCode: "asc" }
      });

      assert.equal(rates.length, 12);

      for (const expected of dataset.rates.rates) {
        const stored = rates.find(
          (rate) =>
            rate.destinationZoneCode ===
            expected.zoneCode
        );

        assert.ok(stored);
        assert.equal(stored.originZoneCode, "Z01");

        assert.equal(
          stored.amount.toFixed(2),
          expected.amount.toFixed(2)
        );
      }

      const changes = dataset.zones.features.map(
        (candidate) => {
          const stored = zones.find(
            (zone) =>
              zone.code === candidate.properties.code
          );

          assert.ok(stored);

          assert.equal(stored.isActive, false);

          assert.equal(
            stored.geometryStatus,
            "DRAFT_UNVERIFIED"
          );

          assert.equal(stored.geometryVersion, 1);

          assert.equal(
            stored.name,
            candidate.properties.name
          );

          const storedGeometry =
            deliveryGeometrySchema.parse(
              stored.geometry
            );

          const geometryChanged =
            !isDeepStrictEqual(
              storedGeometry,
              candidate.geometry
            );

          return {
            code: stored.code,
            geometry: candidate.geometry,
            geometryChanged,
            previousVersion: stored.geometryVersion,
            nextVersion:
              stored.geometryVersion +
              (geometryChanged ? 1 : 0)
          };
        }
      );

      console.table(
        changes.map((change) => ({
          zone: change.code,
          geometryChanged: change.geometryChanged,
          previousVersion: change.previousVersion,
          nextVersion: change.nextVersion
        }))
      );

      console.log("Zones validated: 12");
      console.log("Rates validated: 12");
      console.log("Active rate versions: 0");

      if (!APPLY) {
        return {
          applied: false,
          changedGeometries: changes.filter(
            (change) => change.geometryChanged
          ).length
        };
      }

      // Save a local backup before any database writes.
      const backupDirectory = resolve(
        process.cwd(),
        ".backups",
        "delivery"
      );

      await mkdir(backupDirectory, {
        recursive: true
      });

      const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-");

      const backupPath = resolve(
        backupDirectory,
        `delivery-before-activation-${timestamp}.json`
      );

      await writeFile(
        backupPath,
        JSON.stringify(
          {
            createdAt: new Date().toISOString(),
            datasetHash,
            zones,
            versions,
            rates
          },
          null,
          2
        ),
        {
          encoding: "utf8",
          flag: "wx"
        }
      );

      console.log(`Backup created: ${backupPath}`);

      const activatedAt = new Date();

      for (const change of changes) {
        await tx.deliveryZone.update({
          where: {
            code: change.code
          },

          data: {
            geometry: change.geometry,
            geometryVersion: change.nextVersion,
            geometryStatus: "VERIFIED",
            isActive: true
          }
        });
      }

      await tx.deliveryRateVersion.update({
        where: {
          id: version.id
        },

        data: {
          status: "ACTIVE",
          validFrom: activatedAt,
          validUntil: null
        }
      });

      const activeZones =
        await tx.deliveryZone.count({
          where: {
            isActive: true,
            geometryStatus: "VERIFIED"
          }
        });

      const activeVersions =
        await tx.deliveryRateVersion.count({
          where: {
            status: "ACTIVE"
          }
        });

      assert.equal(activeZones, 12);
      assert.equal(activeVersions, 1);

      return {
        applied: true,
        activatedAt,
        activeZones,
        activeVersions,
        backupPath,
        changedGeometries: changes.filter(
          (change) => change.geometryChanged
        ).length
      };
    },
    {
      isolationLevel: "Serializable",
      maxWait: 10_000,
      timeout: 120_000
    }
  );

  console.log("\nActivation result:");
  console.log(result);

  if (!result.applied) {
    console.log("\nDRY-RUN completed successfully.");
    console.log("Database writes: 0");
    console.log("Delivery remains inactive.");
  } else {
    console.log("\nDelivery activated successfully.");
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      "Delivery activation failed:",
      error instanceof Error
        ? error.message
        : "Unknown error"
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
