import type {
  PrismaClient,
  DeliveryZone,
  DeliveryRate
} from "../../generated/prisma/client.js";

import {
  deliveryGeometrySchema
} from "./delivery.data.js";

import type {
  DeliveryRepository,
  DeliveryZoneRecord,
  DeliveryRateRecord,
  DeliveryRateVersionRecord
} from "./delivery.types.js";

type DeliveryDatabase = Pick<
  PrismaClient,
  | "deliveryZone"
  | "deliveryRateVersion"
  | "deliveryRate"
> & Partial<
  Pick<PrismaClient, "$transaction">
>;

function mapZone(
  zone: DeliveryZone
): DeliveryZoneRecord {
  const geometry = deliveryGeometrySchema.parse(
    zone.geometry
  );

  return {
    code: zone.code,
    name: zone.name,
    slug: zone.slug,
    description: zone.description,
    color: zone.color,
    geometry,
    geometryVersion: zone.geometryVersion,
    geometryStatus: zone.geometryStatus,
    isActive: zone.isActive
  };
}

function mapRate(
  rate: DeliveryRate
): DeliveryRateRecord {
  return {
    id: rate.id,
    versionId: rate.versionId,
    originZoneCode: rate.originZoneCode,
    destinationZoneCode: rate.destinationZoneCode,
    amount: rate.amount.toFixed(2)
  };
}

export class PrismaDeliveryRepository
  implements DeliveryRepository {

  constructor(
    private readonly db: DeliveryDatabase
  ) {}

  async withSnapshot<T>(
    operation: (
      repository: DeliveryRepository
    ) => Promise<T>
  ): Promise<T> {
    if (!this.db.$transaction) {
      return operation(this);
    }

    return this.db.$transaction(
      async (tx) => {
        const repository =
          new PrismaDeliveryRepository(tx);

        return operation(repository);
      },
      {
        isolationLevel: "RepeatableRead",
        maxWait: 5_000,
        timeout: 15_000
      }
    );
  }

  async listZones(): Promise<DeliveryZoneRecord[]> {
    const zones = await this.db.deliveryZone.findMany({
      orderBy: {
        code: "asc"
      }
    });

    return zones.map(mapZone);
  }

  async findZoneByCode(
    code: string
  ): Promise<DeliveryZoneRecord | null> {
    const zone = await this.db.deliveryZone.findUnique({
      where: { code }
    });

    return zone ? mapZone(zone) : null;
  }

  async listActiveRateVersions(
    at: Date
  ): Promise<DeliveryRateVersionRecord[]> {
    if (!Number.isFinite(at.getTime())) {
      throw new RangeError("Invalid reference date.");
    }

    return this.db.deliveryRateVersion.findMany({
      where: {
        status: "ACTIVE",

        AND: [
          {
            OR: [
              { validFrom: null },
              { validFrom: { lte: at } }
            ]
          },
          {
            OR: [
              { validUntil: null },
              { validUntil: { gt: at } }
            ]
          }
        ]
      },

      orderBy: {
        version: "desc"
      }
    });
  }

  async findRate(
    versionId: string,
    originZoneCode: string,
    destinationZoneCode: string
  ): Promise<DeliveryRateRecord | null> {
    const rate = await this.db.deliveryRate.findUnique({
      where: {
        versionId_originZoneCode_destinationZoneCode: {
          versionId,
          originZoneCode,
          destinationZoneCode
        }
      }
    });

    return rate ? mapRate(rate) : null;
  }

  async listRates(
    versionId: string,
    originZoneCode: string
  ): Promise<DeliveryRateRecord[]> {
    const rates = await this.db.deliveryRate.findMany({
      where: {
        versionId,
        originZoneCode
      },

      orderBy: {
        destinationZoneCode: "asc"
      }
    });

    return rates.map(mapRate);
  }
}

export async function withDeliverySnapshot<T>(
  repository: DeliveryRepository,
  operation: (
    repository: DeliveryRepository
  ) => Promise<T>
): Promise<T> {
  if (repository.withSnapshot) {
    return repository.withSnapshot(operation);
  }

  return operation(repository);
}
