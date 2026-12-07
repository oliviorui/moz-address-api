import {
  resolveDeliveryZone,
  validateCoordinates
} from "./delivery.geometry.js";

import {
  withDeliverySnapshot
} from "./delivery.repository.js";

import type {
  DeliveryCoordinates,
  DeliveryGeometryZone,
  DeliveryRepository,
  DeliveryQuoteResult,
  DeliveryServiceOptions,
  DeliveryZoneSummary
} from "./delivery.types.js";

export const DEFAULT_DELIVERY_ORIGIN = "Z01";

function summarizeZone(
  zone: DeliveryGeometryZone
): DeliveryZoneSummary {
  return {
    code: zone.code,
    name: zone.name
  };
}

export function parseRateAmount(amount: string): number {
  if (!/^\d{1,10}\.\d{2}$/.test(amount)) {
    throw new Error("Invalid delivery rate amount.");
  }

  const cents = Number(amount.replace(".", ""));

  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0
  ) {
    throw new Error("Invalid delivery rate amount.");
  }

  return cents / 100;
}

export class DeliveryService {
  private readonly originZoneCode: string;
  private readonly clock: () => Date;

  constructor(
    private readonly repository: DeliveryRepository,
    options: DeliveryServiceOptions = {}
  ) {
    this.originZoneCode =
      options.originZoneCode ??
      DEFAULT_DELIVERY_ORIGIN;

    this.clock =
      options.clock ??
      (() => new Date());
  }

  async quote(
    coordinates: DeliveryCoordinates
  ): Promise<DeliveryQuoteResult> {
    validateCoordinates(coordinates);

    return withDeliverySnapshot(
      this.repository,
      (repository) =>
        this.quoteWithRepository(
          coordinates,
          repository
        )
    );
  }

  private async quoteWithRepository(
    coordinates: DeliveryCoordinates,
    repository: DeliveryRepository
  ): Promise<DeliveryQuoteResult> {
    const zones = await repository.listZones();

    const resolution = resolveDeliveryZone(
      coordinates,
      zones
    );

    switch (resolution.status) {
      case "OUTSIDE_COVERAGE":
        return {
          status: "OUTSIDE_COVERAGE",
          covered: false
        };

      case "AMBIGUOUS_ZONE":
        return {
          status: "AMBIGUOUS_ZONE",
          covered: false,
          zones: resolution.zones.map(summarizeZone)
        };

      case "ZONE_INACTIVE":
        return {
          status: "ZONE_INACTIVE",
          covered: false,
          zone: summarizeZone(resolution.zone)
        };

      case "ZONE_UNVERIFIED":
        return {
          status: "ZONE_UNVERIFIED",
          covered: false,
          zone: summarizeZone(resolution.zone)
        };

      case "COVERED":
        break;
    }

    const destination = resolution.zone;
    const zone = summarizeZone(destination);

    const origin = zones.find(
      (item) => item.code === this.originZoneCode
    );

    if (
      !origin ||
      !origin.isActive ||
      origin.geometryStatus !== "VERIFIED"
    ) {
      return {
        status: "ORIGIN_UNAVAILABLE",
        covered: false,
        zone
      };
    }

    const referenceDate = this.clock();

    if (!Number.isFinite(referenceDate.getTime())) {
      throw new RangeError(
        "Invalid reference date."
      );
    }

    const versions =
      await repository.listActiveRateVersions(
        referenceDate
      );

    if (versions.length === 0) {
      return {
        status: "NO_ACTIVE_RATE_VERSION",
        covered: false,
        zone
      };
    }

    if (versions.length > 1) {
      return {
        status: "AMBIGUOUS_RATE_VERSION",
        covered: false,
        zone
      };
    }

    const version = versions[0]!;

    if (
      version.status !== "ACTIVE" ||
      version.currency !== "MZN" ||
      !Number.isSafeInteger(version.version) ||
      version.version <= 0
    ) {
      throw new Error(
        "Invalid active delivery rate version."
      );
    }

    const rate = await repository.findRate(
      version.id,
      this.originZoneCode,
      destination.code
    );

    if (!rate) {
      return {
        status: "RATE_NOT_FOUND",
        covered: false,
        zone
      };
    }

    if (
      rate.versionId !== version.id ||
      rate.originZoneCode !== this.originZoneCode ||
      rate.destinationZoneCode !== destination.code
    ) {
      throw new Error(
        "Inconsistent delivery rate record."
      );
    }

    const amount = parseRateAmount(rate.amount);

    return {
      status: "COVERED",
      covered: true,
      zone,
      delivery: {
        amount,
        currency: version.currency,
        rateVersion: version.version,
        originZoneCode: this.originZoneCode
      }
    };
  }
}
