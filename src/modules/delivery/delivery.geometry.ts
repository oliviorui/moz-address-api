import { booleanPointInPolygon } from
  "@turf/boolean-point-in-polygon";

import { point } from "@turf/helpers";

import type {
  DeliveryCoordinates,
  DeliveryGeometryZone,
  DeliveryGeometryResult
} from "./delivery.types.js";

export function validateCoordinates(
  coordinates: DeliveryCoordinates
): void {
  const { lat, lng } = coordinates;

  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90
  ) {
    throw new RangeError(
      "Latitude must be between -90 and 90."
    );
  }

  if (
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    throw new RangeError(
      "Longitude must be between -180 and 180."
    );
  }
}

export function findMatchingDeliveryZones(
  coordinates: DeliveryCoordinates,
  zones: readonly DeliveryGeometryZone[]
): DeliveryGeometryZone[] {
  validateCoordinates(coordinates);

  // GeoJSON uses longitude, latitude.
  const location = point([
    coordinates.lng,
    coordinates.lat
  ]);

  return zones
    .filter((zone) =>
      booleanPointInPolygon(
        location,
        zone.geometry,
        {
          ignoreBoundary: false
        }
      )
    )
    .sort((first, second) =>
      first.code.localeCompare(second.code)
    );
}

export function resolveDeliveryZone(
  coordinates: DeliveryCoordinates,
  zones: readonly DeliveryGeometryZone[]
): DeliveryGeometryResult {
  const matches = findMatchingDeliveryZones(
    coordinates,
    zones
  );

  if (matches.length === 0) {
    return {
      status: "OUTSIDE_COVERAGE"
    };
  }

  if (matches.length > 1) {
    return {
      status: "AMBIGUOUS_ZONE",
      zones: matches
    };
  }

  const zone = matches[0]!;

  if (!zone.isActive) {
    return {
      status: "ZONE_INACTIVE",
      zone
    };
  }

  if (zone.geometryStatus !== "VERIFIED") {
    return {
      status: "ZONE_UNVERIFIED",
      zone
    };
  }

  return {
    status: "COVERED",
    zone
  };
}
