import assert from "node:assert/strict";
import { describe, it } from "node:test";

import Fastify from "fastify";
import swagger from "@fastify/swagger";

import {
  deliveryRoutes
} from "../src/modules/delivery/delivery.routes.js";

import type {
  DeliveryRepository,
  DeliveryZoneRecord,
  DeliveryRateRecord,
  DeliveryRateVersionRecord
} from "../src/modules/delivery/delivery.types.js";

const prefix = "/api/v1/delivery";

const referenceDate = new Date(
  "2026-12-05T10:00:00.000Z"
);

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
    color: "#2563eb",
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

const origin = createZone(
  "Z01",
  32,
  33
);

const destination = createZone(
  "Z02",
  33,
  34
);

const version: DeliveryRateVersionRecord = {
  id: "version-1",
  version: 1,
  name: "Delivery rates V1",
  currency: "MZN",
  status: "ACTIVE",
  validFrom: null,
  validUntil: null
};

const rates: DeliveryRateRecord[] = [
  {
    id: "rate-1",
    versionId: version.id,
    originZoneCode: "Z01",
    destinationZoneCode: "Z01",
    amount: "100.00"
  },
  {
    id: "rate-2",
    versionId: version.id,
    originZoneCode: "Z01",
    destinationZoneCode: "Z02",
    amount: "200.00"
  }
];

interface RepositoryOptions {
  zones?: DeliveryZoneRecord[];
  versions?: DeliveryRateVersionRecord[];
  rates?: DeliveryRateRecord[];
}

function createRepository(
  options: RepositoryOptions = {}
): DeliveryRepository {
  const storedZones =
    options.zones ??
    [origin, destination];

  const storedVersions =
    options.versions ??
    [version];

  const storedRates =
    options.rates ??
    rates;

  return {
    async listZones() {
      return storedZones;
    },

    async findZoneByCode(code) {
      return storedZones.find(
        (zone) => zone.code === code
      ) ?? null;
    },

    async listActiveRateVersions(at) {
      return storedVersions.filter(
        (item) =>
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
      return storedRates.find(
        (rate) =>
          rate.versionId === versionId &&
          rate.originZoneCode === originZoneCode &&
          rate.destinationZoneCode ===
            destinationZoneCode
      ) ?? null;
    },

    async listRates(
      versionId,
      originZoneCode
    ) {
      return storedRates.filter(
        (rate) =>
          rate.versionId === versionId &&
          rate.originZoneCode === originZoneCode
      );
    }
  };
}

async function createApp(
  repository = createRepository()
) {
  const app = Fastify({
    logger: false
  });

  app.setErrorHandler(
    (error, _request, reply) => {
      const statusCode =
        (error as {
          statusCode?: number;
        }).statusCode;

      if (
        statusCode !== undefined &&
        statusCode < 500
      ) {
        return reply.send(error);
      }

      return reply
        .status(500)
        .send({
          error: "INTERNAL_SERVER_ERROR",

          message:
            "An unexpected error occurred."
        });
    }
  );

  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",

      info: {
        title: "Delivery API tests",
        version: "1.0.0"
      }
    }
  });

  await app.register(
    deliveryRoutes,
    {
      prefix,
      repository,
      clock: () => referenceDate
    }
  );

  await app.ready();

  return app;
}

describe("Delivery zone routes", () => {
  it("lists public delivery zones", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject({
      method: "GET",
      url: `${prefix}/zones`
    });

    assert.equal(response.statusCode, 200);

    const body = response.json();

    assert.equal(body.total, 2);
    assert.equal(body.data.length, 2);
    assert.equal(body.data[0].code, "Z01");

    assert.equal(
      "geometry" in body.data[0],
      false
    );
  });

  it("excludes inactive and unverified zones", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [
          { ...origin, isActive: false },
          {
            ...destination,
            geometryStatus: "DRAFT_UNVERIFIED"
          }
        ]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones`
    );

    assert.equal(response.statusCode, 200);

    assert.deepEqual(response.json(), {
      data: [],
      total: 0
    });
  });

  it("returns a public zone by code", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones/Z01`
    );

    assert.equal(response.statusCode, 200);

    const body = response.json();

    assert.equal(body.code, "Z01");
    assert.equal(body.isActive, true);
    assert.equal(body.geometryStatus, "VERIFIED");
  });

  it("returns 404 for a missing zone", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones/Z12`
    );

    assert.equal(response.statusCode, 404);

    assert.equal(
      response.json().error,
      "DELIVERY_ZONE_NOT_FOUND"
    );
  });

  it("returns 404 for an inactive zone", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [{
          ...origin,
          isActive: false
        }]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones/Z01`
    );

    assert.equal(response.statusCode, 404);
  });

  it("returns 400 for an invalid zone code", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones/Z99`
    );

    assert.equal(response.statusCode, 400);

    assert.equal(
      response.json().error,
      "INVALID_ZONE_CODE"
    );
  });
});

describe("Delivery GeoJSON route", () => {
  it("returns verified delivery polygons", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones/geojson`
    );

    assert.equal(response.statusCode, 200);

    assert.match(
      String(response.headers["content-type"]),
      /application\/geo\+json/
    );

    const body = response.json();

    assert.equal(
      body.type,
      "FeatureCollection"
    );

    assert.equal(body.features.length, 2);

    assert.deepEqual(
      body.features[0].geometry,
      origin.geometry
    );
  });

  it("returns an empty collection for draft zones", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [{
          ...origin,
          isActive: false,
          geometryStatus: "DRAFT_UNVERIFIED"
        }]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones/geojson`
    );

    assert.equal(response.statusCode, 200);

    assert.deepEqual(response.json(), {
      type: "FeatureCollection",
      features: []
    });
  });
});

describe("Delivery rates route", () => {
  it("returns current delivery rates", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/rates`
    );

    assert.equal(response.statusCode, 200);

    const body = response.json();

    assert.equal(body.total, 2);
    assert.equal(body.originZoneCode, "Z01");
    assert.equal(body.rateVersion.version, 1);
    assert.equal(body.rateVersion.currency, "MZN");

    assert.equal(body.data[0].amount, 100);
    assert.equal(body.data[1].amount, 200);

    assert.equal(
      "id" in body.rateVersion,
      false
    );
  });

  it("excludes rates for inactive destinations", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [
          origin,
          {
            ...destination,
            isActive: false
          }
        ]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/rates`
    );

    assert.equal(response.statusCode, 200);

    const body = response.json();

    assert.equal(body.total, 1);

    assert.equal(
      body.data[0].destinationZoneCode,
      "Z01"
    );
  });

  it("returns 503 without an active rate version", async (t) => {
    const app = await createApp(
      createRepository({
        versions: [{
          ...version,
          status: "DRAFT"
        }]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/rates`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().error,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("returns 503 for ambiguous rate versions", async (t) => {
    const app = await createApp(
      createRepository({
        versions: [
          version,
          {
            ...version,
            id: "version-2",
            version: 2
          }
        ]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/rates`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().error,
      "AMBIGUOUS_RATE_VERSION"
    );
  });

  it("returns 503 for an unavailable origin", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [destination]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/rates`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().error,
      "ORIGIN_UNAVAILABLE"
    );
  });
});

describe("Delivery quote route", () => {
  it("returns a successful delivery quote", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 200);

    assert.deepEqual(response.json(), {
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

  it("returns 400 for missing coordinates", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote`
    );

    assert.equal(response.statusCode, 400);

    assert.equal(
      response.json().error,
      "INVALID_COORDINATES"
    );
  });

  it("returns 400 for invalid coordinates", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    for (const query of [
      "lat=91&lng=32",
      "lat=-25&lng=181",
      "lat=&lng=32",
      "lat=abc&lng=32",
      "lat=NaN&lng=32",
      "lat=Infinity&lng=32",
      "lat=0x10&lng=32"
    ]) {
      const response = await app.inject(
        `${prefix}/quote?${query}`
      );

      assert.equal(response.statusCode, 400);
    }
  });

  it("rejects duplicate coordinates", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25&lat=-26&lng=32`
    );

    assert.equal(response.statusCode, 400);
  });

  it("rejects unsupported query parameters", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5&originZoneCode=Z02`
    );

    assert.equal(response.statusCode, 400);
  });

  it("returns 200 outside coverage", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-20&lng=40`
    );

    assert.equal(response.statusCode, 200);

    assert.deepEqual(response.json(), {
      status: "OUTSIDE_COVERAGE",
      covered: false
    });
  });

  it("returns 200 for ambiguous zones", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33`
    );

    assert.equal(response.statusCode, 200);

    const body = response.json();

    assert.equal(
      body.status,
      "AMBIGUOUS_ZONE"
    );

    assert.equal(body.covered, false);
    assert.equal(body.zones.length, 2);
  });

  it("returns 200 for an inactive destination", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [
          origin,
          {
            ...destination,
            isActive: false
          }
        ]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 200);

    assert.equal(
      response.json().status,
      "ZONE_INACTIVE"
    );

    assert.equal(
      response.json().covered,
      false
    );
  });

  it("returns 200 for an unverified destination", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [
          origin,
          {
            ...destination,
            geometryStatus: "DRAFT_UNVERIFIED"
          }
        ]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 200);

    assert.equal(
      response.json().status,
      "ZONE_UNVERIFIED"
    );
  });

  it("returns 503 without an available origin", async (t) => {
    const app = await createApp(
      createRepository({
        zones: [destination]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().status,
      "ORIGIN_UNAVAILABLE"
    );
  });

  it("returns 503 without an active rate version", async (t) => {
    const app = await createApp(
      createRepository({
        versions: []
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().status,
      "NO_ACTIVE_RATE_VERSION"
    );
  });

  it("returns 503 for ambiguous rate versions", async (t) => {
    const app = await createApp(
      createRepository({
        versions: [
          version,
          {
            ...version,
            id: "version-2",
            version: 2
          }
        ]
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().status,
      "AMBIGUOUS_RATE_VERSION"
    );
  });

  it("returns 503 for a missing rate", async (t) => {
    const app = await createApp(
      createRepository({
        rates: []
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().status,
      "RATE_NOT_FOUND"
    );
  });

  it("returns 500 without exposing database errors", async (t) => {
    const repository = createRepository();

    repository.listZones = async () => {
      throw new Error(
        "Sensitive database connection details"
      );
    };

    const app = await createApp(repository);

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 500);

    assert.deepEqual(response.json(), {
      error: "INTERNAL_SERVER_ERROR",

      message:
        "An unexpected error occurred."
    });

    assert.equal(
      response.body.includes(
        "Sensitive database"
      ),
      false
    );
  });
});

describe("Delivery HTTP protection and documentation", () => {
  it("disables caching for all delivery endpoints", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    for (const path of [
      "/zones",
      "/zones/geojson",
      "/zones/Z01",
      "/rates",
      "/quote?lat=-25.5&lng=33.5"
    ]) {
      const response = await app.inject(
        `${prefix}${path}`
      );

      assert.equal(response.statusCode, 200);

      assert.equal(
        response.headers["cache-control"],
        "no-store"
      );
    }
  });

  it("disables caching for unavailable quotes", async (t) => {
    const app = await createApp(
      createRepository({
        versions: []
      })
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=33.5`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.headers["cache-control"],
      "no-store"
    );
  });

  it("documents all five delivery endpoints", async (t) => {
    const app = await createApp();

    t.after(() => app.close());

    const document = app.swagger();

    assert.ok("paths" in document);

    const paths = document.paths ?? {};

    for (const path of [
      "/zones",
      "/zones/geojson",
      "/zones/{code}",
      "/rates",
      "/quote"
    ]) {
      assert.ok(
        paths[`${prefix}${path}`]?.get,
        `Missing OpenAPI path: ${path}`
      );
    }
  });
});
