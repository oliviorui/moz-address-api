import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildApp
} from "../src/app.js";

import type {
  DeliveryRepository,
  DeliveryZoneRecord,
  DeliveryRateRecord,
  DeliveryRateVersionRecord
} from "../src/modules/delivery/delivery.types.js";

const prefix = "/api/v1/delivery";

const origin: DeliveryZoneRecord = {
  code: "Z01",
  name: "Maputo Central",
  slug: "z01-maputo-central",
  description: null,
  color: "#2563eb",
  geometryVersion: 1,
  geometryStatus: "VERIFIED",
  isActive: true,

  geometry: {
    type: "Polygon",

    coordinates: [[
      [32, -26],
      [33, -26],
      [33, -25],
      [32, -25],
      [32, -26]
    ]]
  }
};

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
  destinationZoneCode: "Z01",
  amount: "100.00"
};

function createRepository(
  draft = false
): DeliveryRepository {
  const zones: DeliveryZoneRecord[] = [
    draft
      ? {
          ...origin,
          isActive: false,
          geometryStatus: "DRAFT_UNVERIFIED"
        }
      : origin
  ];

  return {
    async listZones() {
      return zones;
    },

    async findZoneByCode(code) {
      return zones.find(
        (zone) => zone.code === code
      ) ?? null;
    },

    async listActiveRateVersions() {
      return draft ? [] : [version];
    },

    async findRate(
      versionId,
      originZoneCode,
      destinationZoneCode
    ) {
      if (
        draft ||
        versionId !== rate.versionId ||
        originZoneCode !== rate.originZoneCode ||
        destinationZoneCode !==
          rate.destinationZoneCode
      ) {
        return null;
      }

      return rate;
    },

    async listRates(
      versionId,
      originZoneCode
    ) {
      if (
        draft ||
        versionId !== rate.versionId ||
        originZoneCode !== rate.originZoneCode
      ) {
        return [];
      }

      return [rate];
    }
  };
}

function createApp(
  repository = createRepository()
) {
  return buildApp({
    deliveryRepository: repository,

    checkDatabase: async () => {
      // No database connection is required.
    }
  });
}

describe("Delivery application integration", () => {
  it("registers all five delivery endpoints", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    for (const path of [
      "/zones",
      "/zones/geojson",
      "/zones/Z01",
      "/rates",
      "/quote?lat=-25.5&lng=32.5"
    ]) {
      const response = await app.inject(
        `${prefix}${path}`
      );

      assert.equal(
        response.statusCode,
        200,
        `Unexpected status for ${path}`
      );
    }
  });

  it("does not expose ETags for delivery responses", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    for (const path of [
      "/zones",
      "/zones/geojson",
      "/zones/Z01",
      "/rates",
      "/quote?lat=-25.5&lng=32.5"
    ]) {
      const response = await app.inject(
        `${prefix}${path}`
      );

      assert.equal(response.statusCode, 200);

      assert.equal(
        response.headers.etag,
        undefined
      );

      assert.equal(
        response.headers["cache-control"],
        "no-store"
      );
    }
  });

  it("returns a complete quote for conditional requests", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject({
      method: "GET",

      url:
        `${prefix}/quote?lat=-25.5&lng=32.5`,

      headers: {
        "if-none-match": "*",

        "if-modified-since":
          new Date().toUTCString()
      }
    });

    assert.equal(response.statusCode, 200);

    const body = response.json();

    assert.equal(body.status, "COVERED");
    assert.equal(body.covered, true);
    assert.equal(body.delivery.amount, 100);

    assert.equal(
      response.headers.etag,
      undefined
    );
  });

  it("rejects incomplete delivery rate tables", async (t) => {
    const repository = createRepository();

    repository.listRates = async () => [];

    const app = createApp(repository);

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/rates`
    );

    assert.equal(response.statusCode, 503);

    assert.equal(
      response.json().error,
      "INCOMPLETE_RATE_TABLE"
    );

    assert.equal(
      response.headers["cache-control"],
      "no-store"
    );
  });

  it("returns a complete quote through the main application", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=32.5`
    );

    assert.equal(response.statusCode, 200);

    assert.deepEqual(response.json(), {
      status: "COVERED",
      covered: true,

      zone: {
        code: "Z01",
        name: "Maputo Central"
      },

      delivery: {
        amount: 100,
        currency: "MZN",
        rateVersion: 1,
        originZoneCode: "Z01"
      }
    });
  });

  it("preserves no-store through the global cache hook", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    for (const path of [
      "/zones",
      "/zones/geojson",
      "/zones/Z01",
      "/rates",
      "/quote?lat=-25.5&lng=32.5"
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

  it("preserves no-store for invalid delivery requests", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=91&lng=32`
    );

    assert.equal(response.statusCode, 400);

    assert.equal(
      response.headers["cache-control"],
      "no-store"
    );
  });

  it("does not expose draft zones publicly", async (t) => {
    const app = createApp(
      createRepository(true)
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

  it("does not expose draft rates publicly", async (t) => {
    const app = createApp(
      createRepository(true)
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

    assert.equal(
      response.headers["cache-control"],
      "no-store"
    );
  });

  it("does not calculate quotes for draft zones", async (t) => {
    const app = createApp(
      createRepository(true)
    );

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=32.5`
    );

    assert.equal(response.statusCode, 200);

    assert.deepEqual(response.json(), {
      status: "ZONE_INACTIVE",
      covered: false,

      zone: {
        code: "Z01",
        name: "Maputo Central"
      }
    });
  });

  it("rejects duplicate query parameters", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25&lat=-26&lng=32`
    );

    assert.equal(response.statusCode, 400);
  });

  it("preserves the GeoJSON content type", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/zones/geojson`
    );

    assert.equal(response.statusCode, 200);

    assert.match(
      String(response.headers["content-type"]),
      /application\/geo\+json/
    );
  });

  it("supports browser requests through CORS", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject({
      method: "GET",

      url:
        `${prefix}/quote?lat=-25.5&lng=32.5`,

      headers: {
        origin: "https://example.com"
      }
    });

    assert.equal(response.statusCode, 200);

    assert.ok(
      response.headers[
        "access-control-allow-origin"
      ]
    );
  });

  it("includes all delivery endpoints in the main OpenAPI document", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject(
      "/docs/json"
    );

    assert.equal(response.statusCode, 200);

    const document = response.json();

    for (const path of [
      "/zones",
      "/zones/geojson",
      "/zones/{code}",
      "/rates",
      "/quote"
    ]) {
      assert.ok(
        document.paths[`${prefix}${path}`]?.get,
        `Missing OpenAPI path: ${path}`
      );
    }

    assert.ok(
      document.tags.some(
        (tag: { name: string }) =>
          tag.name === "Delivery"
      )
    );
  });

it("keeps administrative routes registered", async (t) => {
  const app = createApp();

  t.after(() => app.close());

  const response = await app.inject(
    "/docs/json"
  );

  assert.equal(response.statusCode, 200);

  const document = response.json();

  for (const path of [
    "/api/v1/provinces/",
    "/api/v1/districts/",
    "/api/v1/administrative-posts/",
    "/api/v1/localities/",
    "/api/v1/sources/",
    "/api/v1/search/",
    "/api/v1/tree/",
    "/api/v1/coverage/"
  ]) {
    assert.ok(
      document.paths[path]?.get,
      `Missing administrative path: ${path}`
    );
  }
});

  it("preserves health checks", async (t) => {
    const app = createApp();

    t.after(() => app.close());

    const response = await app.inject(
      "/health"
    );

    assert.equal(response.statusCode, 200);

    assert.deepEqual(response.json(), {
      status: "ok"
    });
  });

  it("handles repository errors through the global error handler", async (t) => {
    const repository = createRepository();

    repository.listZones = async () => {
      throw new Error(
        "Simulated repository failure"
      );
    };

    const app = createApp(repository);

    t.after(() => app.close());

    const response = await app.inject(
      `${prefix}/quote?lat=-25.5&lng=32.5`
    );

    assert.equal(response.statusCode, 500);

    assert.deepEqual(response.json(), {
      error: "INTERNAL_SERVER_ERROR",

      message:
        "An unexpected error occurred."
    });
  });

  it("does not return a stale quote for a conditional request", async (t) => {
    const repository = createRepository();

    let amount = "100.00";

    repository.findRate = async () => ({
      ...rate,
      amount
    });

    const app = createApp(repository);

    t.after(() => app.close());

    const url =
      `${prefix}/quote?lat=-25.5&lng=32.5`;

    const first = await app.inject(url);

    assert.equal(first.statusCode, 200);

    assert.equal(
      first.json().delivery.amount,
      100
    );

    amount = "150.00";

    const previousEtag =
      first.headers.etag;

    const second = await app.inject({
      method: "GET",
      url,

      headers: previousEtag
        ? {
            "if-none-match": String(previousEtag)
          }
        : {}
    });

    assert.equal(second.statusCode, 200);

    assert.equal(
      second.json().delivery.amount,
      150
    );

    assert.equal(
      second.headers["cache-control"],
      "no-store"
    );
  });
});
