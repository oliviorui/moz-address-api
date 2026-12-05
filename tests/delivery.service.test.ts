import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  loadDeliveryData
} from "../src/modules/delivery/delivery.data.js";

import {
  point
} from "@turf/helpers";

import {
  booleanPointInPolygon
} from "@turf/boolean-point-in-polygon";

import {
  DeliveryService
} from "../src/modules/delivery/delivery.service.js";

import type {
  DeliveryRepository,
  DeliveryZoneRecord,
  DeliveryRateVersionRecord,
  DeliveryRateRecord
} from "../src/modules/delivery/delivery.types.js";

function createZone(
  code: string,
  minLng: number,
  maxLng: number
): DeliveryZoneRecord {
  return {
    code,
    name: `Zone ${code}`,
    slug: code.toLowerCase(),
    description: null,
    color: null,
    geometryVersion: 1,
    geometryStatus: "VERIFIED",
    isActive: true,

    geometry: {
      type: "Polygon",
      coordinates: [[
        [minLng, -26],
        [maxLng, -26],
        [maxLng, -25],
        [minLng, -25],
        [minLng, -26]
      ]]
    }
  };
}

const origin = createZone("Z01", 32, 33);
const destination = createZone("Z02", 33, 34);

const version: DeliveryRateVersionRecord = {
  id: "version-1",
  version: 1,
  name: "Delivery rates V1",
  currency: "MZN",
  status: "ACTIVE",
  validFrom: null,
  validUntil: null
};

const rate: DeliveryRateRecord = {
  id: "rate-1",
  versionId: version.id,
  originZoneCode: "Z01",
  destinationZoneCode: "Z02",
  amount: "200.00"
};

const coordinates = {
  lat: -25.5,
  lng: 33.5
};

const referenceDate = new Date(
  "2026-12-05T10:00:00.000Z"
);

interface RepositoryOptions {
  zones?: DeliveryZoneRecord[];
  versions?: DeliveryRateVersionRecord[];
  rates?: DeliveryRateRecord[];
}

function createRepository(
  options: RepositoryOptions = {}
): DeliveryRepository {
  const zones =
    options.zones ?? [origin, destination];

  const versions =
    options.versions ?? [version];

  const rates =
    options.rates ?? [rate];

  return {
    async listZones() {
      return zones;
    },

    async findZoneByCode(code) {
      return zones.find(
        (zone) => zone.code === code
      ) ?? null;
    },

    async listActiveRateVersions(at) {
      return versions.filter((item) =>
        item.status === "ACTIVE" &&
        (
          item.validFrom === null ||
          item.validFrom <= at
        ) &&
        (
          item.validUntil === null ||
          item.validUntil > at
        )
      );
    },

    async findRate(
      versionId,
      originZoneCode,
      destinationZoneCode
    ) {
      return rates.find((item) =>
        item.versionId === versionId &&
        item.originZoneCode === originZoneCode &&
        item.destinationZoneCode === destinationZoneCode
      ) ?? null;
    },

    async listRates(versionId, originZoneCode) {
      return rates.filter((item) =>
        item.versionId === versionId &&
        item.originZoneCode === originZoneCode
      );
    }
  };
}

function createService(
  options: RepositoryOptions = {}
): DeliveryService {
  return new DeliveryService(
    createRepository(options),
    {
      clock: () => referenceDate
    }
  );
}

describe("Delivery service", () => {
  it("returns a complete delivery quote", async () => {
    const result = await createService().quote(
      coordinates
    );

    assert.deepEqual(result, {
      status: "COVERED",
      covered: true,
      zone: {
        code: "Z02",
        name: "Zone Z02"
      },
      delivery: {
        amount: 200,
        currency: "MZN",
        rateVersion: 1,
        originZoneCode: "Z01"
      }
    });
  });

  it("supports delivery within the origin zone", async () => {
    const service = createService({
      rates: [{
        ...rate,
        destinationZoneCode: "Z01",
        amount: "100.00"
      }]
    });

    const result = await service.quote({
      lat: -25.5,
      lng: 32.5
    });

    assert.equal(result.status, "COVERED");

    if (result.covered) {
      assert.equal(result.delivery.amount, 100);
    }
  });

  it("rejects invalid coordinates", async () => {
    await assert.rejects(
      createService().quote({
        lat: 91,
        lng: 32
      }),
      RangeError
    );
  });

  it("returns outside coverage", async () => {
    const result = await createService().quote({
      lat: -20,
      lng: 40
    });

    assert.deepEqual(result, {
      status: "OUTSIDE_COVERAGE",
      covered: false
    });
  });

  it("returns ambiguous zones", async () => {
    const result = await createService().quote({
      lat: -25.5,
      lng: 33
    });

    assert.deepEqual(result, {
      status: "AMBIGUOUS_ZONE",
      covered: false,
      zones: [
        { code: "Z01", name: "Zone Z01" },
        { code: "Z02", name: "Zone Z02" }
      ]
    });
  });

  it("rejects inactive destinations", async () => {
    const service = createService({
      zones: [
        origin,
        { ...destination, isActive: false }
      ]
    });

    const result = await service.quote(coordinates);

    assert.equal(result.status, "ZONE_INACTIVE");
    assert.equal(result.covered, false);
  });

  it("rejects unverified destinations", async () => {
    const service = createService({
      zones: [
        origin,
        {
          ...destination,
          geometryStatus: "DRAFT_UNVERIFIED"
        }
      ]
    });

    const result = await service.quote(coordinates);

    assert.equal(result.status, "ZONE_UNVERIFIED");
    assert.equal(result.covered, false);
  });

  it("rejects an inactive origin", async () => {
    const service = createService({
      zones: [
        { ...origin, isActive: false },
        destination
      ]
    });

    const result = await service.quote(coordinates);

    assert.equal(result.status, "ORIGIN_UNAVAILABLE");
  });

  it("rejects an unverified origin", async () => {
    const service = createService({
      zones: [
        {
          ...origin,
          geometryStatus: "DRAFT_UNVERIFIED"
        },
        destination
      ]
    });

    const result = await service.quote(coordinates);

    assert.equal(result.status, "ORIGIN_UNAVAILABLE");
  });

  it("rejects a missing origin", async () => {
    const service = createService({
      zones: [destination]
    });

    const result = await service.quote(coordinates);

    assert.equal(result.status, "ORIGIN_UNAVAILABLE");
  });

  it("handles missing active rate versions", async () => {
    const result = await createService({
      versions: []
    }).quote(coordinates);

    assert.equal(
      result.status,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("does not use draft rate versions", async () => {
    const result = await createService({
      versions: [{
        ...version,
        status: "DRAFT"
      }]
    }).quote(coordinates);

    assert.equal(
      result.status,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("does not use archived rate versions", async () => {
    const result = await createService({
      versions: [{
        ...version,
        status: "ARCHIVED"
      }]
    }).quote(coordinates);

    assert.equal(
      result.status,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("does not use future rate versions", async () => {
    const result = await createService({
      versions: [{
        ...version,
        validFrom: new Date(
          "2026-12-06T00:00:00.000Z"
        )
      }]
    }).quote(coordinates);

    assert.equal(
      result.status,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("does not use expired rate versions", async () => {
    const result = await createService({
      versions: [{
        ...version,
        validUntil: new Date(
          "2026-12-04T00:00:00.000Z"
        )
      }]
    }).quote(coordinates);

    assert.equal(
      result.status,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("includes the start of the validity period", async () => {
    const result = await createService({
      versions: [{
        ...version,
        validFrom: referenceDate
      }]
    }).quote(coordinates);

    assert.equal(result.status, "COVERED");
  });

  it("excludes the end of the validity period", async () => {
    const result = await createService({
      versions: [{
        ...version,
        validUntil: referenceDate
      }]
    }).quote(coordinates);

    assert.equal(
      result.status,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("rejects multiple active rate versions", async () => {
    const result = await createService({
      versions: [
        version,
        {
          ...version,
          id: "version-2",
          version: 2
        }
      ]
    }).quote(coordinates);

    assert.equal(
      result.status,
      "AMBIGUOUS_RATE_VERSION"
    );
  });

  it("handles missing delivery rates", async () => {
    const result = await createService({
      rates: []
    }).quote(coordinates);

    assert.equal(result.status, "RATE_NOT_FOUND");
    assert.equal(result.covered, false);
  });

  it("supports fractional monetary amounts", async () => {
    const result = await createService({
      rates: [{
        ...rate,
        amount: "250.75"
      }]
    }).quote(coordinates);

    assert.equal(result.status, "COVERED");

    if (result.covered) {
      assert.equal(result.delivery.amount, 250.75);
    }
  });

  it("rejects invalid monetary amounts", async () => {
    for (const amount of [
      "-100.00",
      "0.00",
      "NaN",
      "Infinity",
      "200.999",
      "200abc"
    ]) {
      await assert.rejects(
        createService({
          rates: [{ ...rate, amount }]
        }).quote(coordinates),
        /Invalid delivery rate amount/
      );
    }
  });

  it("rejects inconsistent rate records", async () => {
    const repository = createRepository();

    repository.findRate = async () => ({
      ...rate,
      destinationZoneCode: "Z99"
    });

    const service = new DeliveryService(repository);

    await assert.rejects(
      service.quote(coordinates),
      /Inconsistent delivery rate record/
    );
  });

  it("propagates repository errors", async () => {
    const repository = createRepository();

    repository.listZones = async () => {
      throw new Error("Database unavailable");
    };

    const service = new DeliveryService(repository);

    await assert.rejects(
      service.quote(coordinates),
      /Database unavailable/
    );
  });

  it("does not query rates outside coverage", async () => {
    const repository = createRepository();

    repository.listActiveRateVersions = async () => {
      throw new Error("Unexpected version lookup");
    };

    repository.findRate = async () => {
      throw new Error("Unexpected rate lookup");
    };

    const service = new DeliveryService(repository);

    const result = await service.quote({
      lat: -20,
      lng: 40
    });

    assert.equal(
      result.status,
      "OUTSIDE_COVERAGE"
    );
  });

  it("supports an internally configured origin", async () => {
    const repository = createRepository({
      rates: [{
        ...rate,
        originZoneCode: "Z02",
        destinationZoneCode: "Z01",
        amount: "175.00"
      }]
    });

    const service = new DeliveryService(
      repository,
      {
        originZoneCode: "Z02",
        clock: () => referenceDate
      }
    );

    const result = await service.quote({
      lat: -25.5,
      lng: 32.5
    });

    assert.equal(result.status, "COVERED");

    if (result.covered) {
      assert.equal(
        result.delivery.originZoneCode,
        "Z02"
      );

      assert.equal(result.delivery.amount, 175);
    }
  });
});

describe("Delivery service with real V1 dataset", () => {
  const dataset = loadDeliveryData();

  const zones: DeliveryZoneRecord[] =
    dataset.zones.features.map((feature) => ({
      code: feature.properties.code,
      name: feature.properties.name,
      slug: feature.properties.code.toLowerCase(),
      description: null,
      color: null,
      geometry: feature.geometry,
      geometryVersion: 1,
      geometryStatus: "VERIFIED",
      isActive: true
    }));

  const rates: DeliveryRateRecord[] =
    dataset.rates.rates.map((item) => ({
      id: `rate-${item.zoneCode}`,
      versionId: version.id,
      originZoneCode: "Z01",
      destinationZoneCode: item.zoneCode,
      amount: item.amount.toFixed(2)
    }));

  function findInteriorCoordinates(
    zone: DeliveryZoneRecord
  ) {
    const polygons =
      zone.geometry.type === "Polygon"
        ? [zone.geometry.coordinates]
        : zone.geometry.coordinates;

    for (const polygon of polygons) {
      const ring = polygon[0]!;

      const lngs = ring.map(
        (position) => position[0]!
      );

      const lats = ring.map(
        (position) => position[1]!
      );

      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);

      for (let x = 0; x < 30; x++) {
        for (let y = 0; y < 30; y++) {
          const lng =
            minLng +
            (maxLng - minLng) * (x + 0.5) / 30;

          const lat =
            minLat +
            (maxLat - minLat) * (y + 0.5) / 30;

          const location = point([lng, lat]);

          const matches = zones.filter((item) =>
            booleanPointInPolygon(
              location,
              item.geometry
            )
          );

          if (
            matches.length === 1 &&
            matches[0]?.code === zone.code &&
            booleanPointInPolygon(
              location,
              zone.geometry,
              { ignoreBoundary: true }
            )
          ) {
            return { lat, lng };
          }
        }
      }
    }

    throw new Error(
      `No unambiguous interior point for ${zone.code}`
    );
  }

  for (const expected of dataset.rates.rates) {
    it(
      `returns the approved price for ${expected.zoneCode}`,
      async () => {
        const zone = zones.find(
          (item) => item.code === expected.zoneCode
        );

        assert.ok(zone);

        const coordinates =
          findInteriorCoordinates(zone);

        const service = createService({
          zones,
          rates
        });

        const result = await service.quote(
          coordinates
        );

        assert.equal(result.status, "COVERED");

        if (result.covered) {
          assert.equal(
            result.zone.code,
            expected.zoneCode
          );

          assert.equal(
            result.delivery.amount,
            expected.amount
          );

          assert.equal(
            result.delivery.currency,
            "MZN"
          );

          assert.equal(
            result.delivery.rateVersion,
            1
          );
        }
      }
    );
  }

  it("does not quote using the actual draft state", async () => {
    const draftZones: DeliveryZoneRecord[] =
      zones.map((zone) => ({
        ...zone,
        isActive: false,
        geometryStatus: "DRAFT_UNVERIFIED"
      }));

    const zone = zones.find(
      (item) => item.code === "Z01"
    );

    assert.ok(zone);

    const service = createService({
      zones: draftZones,
      rates,
      versions: [{
        ...version,
        status: "DRAFT"
      }]
    });

    const result = await service.quote(
      findInteriorCoordinates(zone)
    );

    assert.equal(result.status, "ZONE_INACTIVE");
    assert.equal(result.covered, false);
  });
});
