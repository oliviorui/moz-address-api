import "dotenv/config";

import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { booleanValid } from "@turf/boolean-valid";

import {
  PrismaClient
} from "../../src/generated/prisma/client.js";

import {
  loadDeliveryData,
  createDeliveryZoneSlug
} from "../../src/modules/delivery/delivery.data.js";

async function main() {
  const { zones, rates } = loadDeliveryData();

  for (const zone of zones.features) {
    if (!booleanValid(zone.geometry)) {
      throw new Error(
        `Invalid geometry: ${zone.properties.code}`
      );
    }
  }

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not defined.");
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    console.log("\nStarting delivery seed...\n");

    await prisma.$transaction(async (tx) => {
      const existingVersion =
        await tx.deliveryRateVersion.findUnique({
          where: { version: rates.version }
        });

      if (
        existingVersion &&
        existingVersion.status !== "DRAFT"
      ) {
        throw new Error(
          "Cannot modify an active or archived rate version."
        );
      }

      for (const zone of zones.features) {
        const { properties, geometry } = zone;

        const existingZone =
          await tx.deliveryZone.findUnique({
            where: { code: properties.code }
          });

        if (
          existingZone &&
          (
            existingZone.isActive ||
            existingZone.geometryStatus !== "DRAFT_UNVERIFIED" ||
            existingZone.geometryVersion !== 1
          )
        ) {
          throw new Error(
            `Cannot overwrite protected zone ${properties.code}.`
          );
        }

        const data = {
          name: properties.name,

          slug: createDeliveryZoneSlug(
            properties.code,
            properties.name
          ),

          description: properties.description ?? null,
          color: properties.fill ?? properties.stroke ?? null,
          geometry,
          geometryVersion: 1,
          geometryStatus: "DRAFT_UNVERIFIED" as const,
          isActive: false
        };

        await tx.deliveryZone.upsert({
          where: {
            code: properties.code
          },

          update: data,

          create: {
            code: properties.code,
            ...data
          }
        });

        console.log(
          `Zone: ${properties.code} - ${properties.name}`
        );
      }

      const version =
        await tx.deliveryRateVersion.upsert({
          where: {
            version: rates.version
          },

          update: {
            name: "Delivery rates V1",
            currency: rates.currency
          },

          create: {
            version: rates.version,
            name: "Delivery rates V1",
            currency: rates.currency,
            status: "DRAFT"
          }
        });

      for (const rate of rates.rates) {
        await tx.deliveryRate.upsert({
          where: {
            versionId_originZoneCode_destinationZoneCode: {
              versionId: version.id,
              originZoneCode: rates.originZoneCode,
              destinationZoneCode: rate.zoneCode
            }
          },

          update: {
            amount: rate.amount
          },

          create: {
            versionId: version.id,
            originZoneCode: rates.originZoneCode,
            destinationZoneCode: rate.zoneCode,
            amount: rate.amount
          }
        });

        console.log(
          `Rate: ${rates.originZoneCode} -> ` +
          `${rate.zoneCode}: ${rate.amount} MZN`
        );
      }

      const zoneCount = await tx.deliveryZone.count({
        where: {
          code: {
            in: zones.features.map(
              (zone) => zone.properties.code
            )
          }
        }
      });

      const rateCount = await tx.deliveryRate.count({
        where: {
          versionId: version.id,
          originZoneCode: rates.originZoneCode
        }
      });

      if (zoneCount !== 12 || rateCount !== 12) {
        throw new Error("Unexpected delivery record count.");
      }
    }, {
      maxWait: 10_000,
      timeout: 120_000,
      isolationLevel: "Serializable"
    });

    console.log("\nDelivery seed completed.");
    console.log("Zones: 12");
    console.log("Rates: 12");
    console.log("Rate version: 1 (DRAFT)");
    console.log("Zones remain inactive.");
  } finally {
    try {
      await prisma.$disconnect();
    } finally {
      await pool.end();
    }
  }
}

main().catch((error) => {
  console.error("Delivery seed failed:", error);
  process.exitCode = 1;
});
