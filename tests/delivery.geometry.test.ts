import {
  loadDeliveryData
} from "../src/modules/delivery/delivery.data.js";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  validateCoordinates,
  findMatchingDeliveryZones,
  resolveDeliveryZone
} from "../src/modules/delivery/delivery.geometry.js";

import type {
  DeliveryGeometryZone
} from "../src/modules/delivery/delivery.types.js";

function createZone(
  code: string,
  minLng: number,
  minLat: number,
  maxLng: number,
  maxLat: number
): DeliveryGeometryZone {
  return {
    code,
    name: `Zone ${code}`,
    geometryVersion: 1,
    geometryStatus: "VERIFIED",
    isActive: true,

    geometry: {
      type: "Polygon",
      coordinates: [[
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat]
      ]]
    }
  };
}

const zoneA = createZone(
  "Z01", 32, -26, 33, -25
);

const zoneB = createZone(
  "Z02", 33, -26, 34, -25
);

describe("Delivery coordinates", () => {
  it("accepts valid coordinates", () => {
    assert.doesNotThrow(() =>
      validateCoordinates({
        lat: -25.965,
        lng: 32.583
      })
    );
  });

  it("rejects invalid latitude", () => {
    assert.throws(() =>
      validateCoordinates({
        lat: 91,
        lng: 32
      }),
      RangeError
    );
  });

  it("rejects invalid longitude", () => {
    assert.throws(() =>
      validateCoordinates({
        lat: -25,
        lng: 181
      }),
      RangeError
    );
  });

  it("rejects NaN coordinates", () => {
    assert.throws(() =>
      validateCoordinates({
        lat: NaN,
        lng: 32
      }),
      RangeError
    );
  });

  it("rejects infinite coordinates", () => {
    assert.throws(() =>
      validateCoordinates({
        lat: -25,
        lng: Infinity
      }),
      RangeError
    );
  });
});

describe("Delivery geometry engine", () => {
  it("identifies a point inside a zone", () => {
    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 32.5 },
      [zoneA, zoneB]
    );

    assert.equal(result.status, "COVERED");

    if (result.status === "COVERED") {
      assert.equal(result.zone.code, "Z01");
    }
  });

  it("identifies a point outside coverage", () => {
    const result = resolveDeliveryZone(
      { lat: -24, lng: 35 },
      [zoneA, zoneB]
    );

    assert.equal(
      result.status,
      "OUTSIDE_COVERAGE"
    );
  });

  it("handles an empty zone collection", () => {
    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 32.5 },
      []
    );

    assert.equal(
      result.status,
      "OUTSIDE_COVERAGE"
    );
  });

  it("includes points on polygon boundaries", () => {
    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 32 },
      [zoneA]
    );

    assert.equal(result.status, "COVERED");
  });

  it("detects shared boundaries as ambiguous", () => {
    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 33 },
      [zoneA, zoneB]
    );

    assert.equal(
      result.status,
      "AMBIGUOUS_ZONE"
    );
  });

  it("detects overlapping zones", () => {
    const overlappingZone = createZone(
      "Z03", 32.4, -26, 33.4, -25
    );

    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 32.5 },
      [zoneA, overlappingZone]
    );

    assert.equal(
      result.status,
      "AMBIGUOUS_ZONE"
    );
  });

  it("returns matches in stable code order", () => {
    const matches = findMatchingDeliveryZones(
      { lat: -25.5, lng: 33 },
      [zoneB, zoneA]
    );

    assert.deepEqual(
      matches.map((zone) => zone.code),
      ["Z01", "Z02"]
    );
  });

  it("identifies inactive zones", () => {
    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 32.5 },
      [{ ...zoneA, isActive: false }]
    );

    assert.equal(
      result.status,
      "ZONE_INACTIVE"
    );
  });

  it("rejects unverified zones for coverage", () => {
    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 32.5 },
      [{
        ...zoneA,
        geometryStatus: "DRAFT_UNVERIFIED"
      }]
    );

    assert.equal(
      result.status,
      "ZONE_UNVERIFIED"
    );
  });

  it("does not hide ambiguity with inactive zones", () => {
    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 33 },
      [
        zoneA,
        { ...zoneB, isActive: false }
      ]
    );

    assert.equal(
      result.status,
      "AMBIGUOUS_ZONE"
    );
  });

  it("supports polygons with holes", () => {
    const zoneWithHole: DeliveryGeometryZone = {
      ...zoneA,

      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [32, -26],
            [33, -26],
            [33, -25],
            [32, -25],
            [32, -26]
          ],
          [
            [32.4, -25.6],
            [32.4, -25.4],
            [32.6, -25.4],
            [32.6, -25.6],
            [32.4, -25.6]
          ]
        ]
      }
    };

    const result = resolveDeliveryZone(
      { lat: -25.5, lng: 32.5 },
      [zoneWithHole]
    );

    assert.equal(
      result.status,
      "OUTSIDE_COVERAGE"
    );
  });

  it("supports MultiPolygon geometries", () => {
    const multiZone: DeliveryGeometryZone = {
      ...zoneA,

      geometry: {
        type: "MultiPolygon",
        coordinates: [
          [[
            [32, -26],
            [33, -26],
            [33, -25],
            [32, -25],
            [32, -26]
          ]],
          [[
            [34, -26],
            [35, -26],
            [35, -25],
            [34, -25],
            [34, -26]
          ]]
        ]
      }
    };

    for (const lng of [32.5, 34.5]) {
      const result = resolveDeliveryZone(
        { lat: -25.5, lng },
        [multiZone]
      );

      assert.equal(result.status, "COVERED");
    }
  });

  it("uses longitude before latitude", () => {
    const result = resolveDeliveryZone(
      { lat: 32.5, lng: -25.5 },
      [zoneA]
    );

    assert.equal(
      result.status,
      "OUTSIDE_COVERAGE"
    );
  });
});

describe("Real delivery dataset", () => {
  function getZones(): DeliveryGeometryZone[] {
    const { zones } = loadDeliveryData();

    return zones.features.map((zone) => ({
      code: zone.properties.code,
      name: zone.properties.name,
      geometry: zone.geometry,
      geometryVersion: 1,
      geometryStatus: "DRAFT_UNVERIFIED",
      isActive: false
    }));
  }

  it("processes all 12 real geometries", () => {
    const zones = getZones();

    assert.equal(zones.length, 12);

    assert.doesNotThrow(() =>
      findMatchingDeliveryZones(
        { lat: -25.965, lng: 32.583 },
        zones
      )
    );
  });

  it("does not expose draft zones as covered", () => {
    const result = resolveDeliveryZone(
      { lat: -25.965, lng: 32.583 },
      getZones()
    );

    assert.notEqual(result.status, "COVERED");
  });

  it("rejects coverage far outside Mozambique", () => {
    const result = resolveDeliveryZone(
      { lat: 51.5074, lng: -0.1278 },
      getZones()
    );

    assert.equal(
      result.status,
      "OUTSIDE_COVERAGE"
    );
  });
});
