import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  deliveryAmountSchema,
  deliveryQuoteQuerySchema,
  deliveryZoneParamsSchema,
  deliveryQuoteResponseSchema,
  deliveryZonesResponseSchema,
  deliveryGeoJsonResponseSchema,
  deliveryRatesResponseSchema
} from "../src/modules/delivery/delivery.schemas.js";

const zone = {
  code: "Z01",
  name: "Maputo Central"
};

const success = {
  status: "COVERED",
  covered: true,
  zone,

  delivery: {
    amount: 100,
    currency: "MZN",
    rateVersion: 1,
    originZoneCode: "Z01"
  }
};

describe("Delivery query schemas", () => {
  it("parses coordinates from query strings", () => {
    assert.deepEqual(
      deliveryQuoteQuerySchema.parse({
        lat: "-25.965",
        lng: "32.583"
      }),
      {
        lat: -25.965,
        lng: 32.583
      }
    );
  });

  it("accepts numeric coordinates", () => {
    assert.equal(
      deliveryQuoteQuerySchema.safeParse({
        lat: -25.965,
        lng: 32.583
      }).success,
      true
    );
  });

  it("accepts coordinate boundaries", () => {
    for (const lat of [-90, 90]) {
      for (const lng of [-180, 180]) {
        assert.equal(
          deliveryQuoteQuerySchema.safeParse({
            lat,
            lng
          }).success,
          true
        );
      }
    }
  });

  it("rejects missing coordinates", () => {
    assert.equal(
      deliveryQuoteQuerySchema.safeParse({
        lat: -25
      }).success,
      false
    );
  });

  it("rejects invalid latitude", () => {
    assert.equal(
      deliveryQuoteQuerySchema.safeParse({
        lat: 91,
        lng: 32
      }).success,
      false
    );
  });

  it("rejects invalid longitude", () => {
    assert.equal(
      deliveryQuoteQuerySchema.safeParse({
        lat: -25,
        lng: 181
      }).success,
      false
    );
  });

  it("rejects empty coordinate strings", () => {
    for (const lat of ["", " ", "\t"]) {
      assert.equal(
        deliveryQuoteQuerySchema.safeParse({
          lat,
          lng: "32"
        }).success,
        false
      );
    }
  });

  it("rejects non-numeric coordinates", () => {
    for (const lat of [
      "abc",
      "NaN",
      "Infinity",
      "0x10",
      "-25abc"
    ]) {
      assert.equal(
        deliveryQuoteQuerySchema.safeParse({
          lat,
          lng: "32"
        }).success,
        false
      );
    }
  });

  it("rejects null, boolean and array coordinates", () => {
    for (const lat of [
      null,
      true,
      false,
      ["-25"]
    ]) {
      assert.equal(
        deliveryQuoteQuerySchema.safeParse({
          lat,
          lng: 32
        }).success,
        false
      );
    }
  });

  it("rejects non-finite numeric coordinates", () => {
    for (const lat of [
      NaN,
      Infinity,
      -Infinity
    ]) {
      assert.equal(
        deliveryQuoteQuerySchema.safeParse({
          lat,
          lng: 32
        }).success,
        false
      );
    }
  });

  it("rejects unsupported query parameters", () => {
    assert.equal(
      deliveryQuoteQuerySchema.safeParse({
        lat: -25,
        lng: 32,
        originZoneCode: "Z02"
      }).success,
      false
    );
  });
});

describe("Delivery zone schemas", () => {
  it("accepts all V1 zone codes", () => {
    for (let i = 1; i <= 12; i++) {
      const code =
        `Z${String(i).padStart(2, "0")}`;

      assert.equal(
        deliveryZoneParamsSchema.safeParse({
          code
        }).success,
        true
      );
    }
  });

  it("rejects invalid zone codes", () => {
    for (const code of [
      "Z00",
      "Z13",
      "Z99",
      "Z1",
      "z01",
      "",
      "Z001"
    ]) {
      assert.equal(
        deliveryZoneParamsSchema.safeParse({
          code
        }).success,
        false
      );
    }
  });

  it("accepts an empty public zone collection", () => {
    assert.equal(
      deliveryZonesResponseSchema.safeParse({
        data: [],
        total: 0
      }).success,
      true
    );
  });

  it("rejects inactive zones in public collections", () => {
    assert.equal(
      deliveryZonesResponseSchema.safeParse({
        data: [{
          ...zone,
          slug: "z01-maputo-central",
          description: null,
          color: null,
          geometryVersion: 1,
          geometryStatus: "VERIFIED",
          isActive: false
        }],
        total: 1
      }).success,
      false
    );
  });

  it("rejects unverified public zones", () => {
    assert.equal(
      deliveryZonesResponseSchema.safeParse({
        data: [{
          ...zone,
          slug: "z01-maputo-central",
          description: null,
          color: null,
          geometryVersion: 1,
          geometryStatus: "DRAFT_UNVERIFIED",
          isActive: true
        }],
        total: 1
      }).success,
      false
    );
  });
});

describe("Delivery monetary schemas", () => {
  it("accepts positive monetary amounts", () => {
    for (const amount of [
      0.01,
      100,
      250.75,
      400,
      9999999999.99
    ]) {
      assert.equal(
        deliveryAmountSchema.safeParse(amount).success,
        true
      );
    }
  });

  it("rejects invalid monetary amounts", () => {
    for (const amount of [
      0,
      -100,
      NaN,
      Infinity,
      100.123,
      10000000000,
      "100"
    ]) {
      assert.equal(
        deliveryAmountSchema.safeParse(amount).success,
        false
      );
    }
  });
});

describe("Delivery quote response schemas", () => {
  it("accepts a complete successful quote", () => {
    assert.deepEqual(
      deliveryQuoteResponseSchema.parse(success),
      success
    );
  });

  it("rejects covered quotes without delivery details", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        status: "COVERED",
        covered: true,
        zone
      }).success,
      false
    );
  });

  it("rejects inconsistent covered status", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        ...success,
        covered: false
      }).success,
      false
    );
  });

  it("accepts outside coverage responses", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        status: "OUTSIDE_COVERAGE",
        covered: false
      }).success,
      true
    );
  });

  it("rejects monetary details outside coverage", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        status: "OUTSIDE_COVERAGE",
        covered: false,
        delivery: success.delivery
      }).success,
      false
    );
  });

  it("enforces exact monetary precision", () => {
    const validAmounts = [
      0.01,
      0.29,
      100,
      100.50,
      250.99,
      9999999999.99
    ];

    const invalidAmounts = [
      0,
      -100,
      0.000001,
      0.009,
      100.001,
      100.000001,
      250.999,
      10000000000
    ];

    for (const amount of validAmounts) {
      assert.equal(
        deliveryAmountSchema.safeParse(amount).success,
        true,
        `Expected valid amount: ${amount}`
      );
    }

    for (const amount of invalidAmounts) {
      assert.equal(
        deliveryAmountSchema.safeParse(amount).success,
        false,
        `Expected invalid amount: ${amount}`
      );
    }
  });

  it("accepts ambiguous zone responses", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        status: "AMBIGUOUS_ZONE",
        covered: false,
        zones: [
          zone,
          {
            code: "Z02",
            name: "São Dâmaso / Machava"
          }
        ]
      }).success,
      true
    );
  });

  it("rejects ambiguity with fewer than two zones", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        status: "AMBIGUOUS_ZONE",
        covered: false,
        zones: [zone]
      }).success,
      false
    );
  });

  it("accepts all unavailable quote statuses", () => {
    for (const status of [
      "ZONE_INACTIVE",
      "ZONE_UNVERIFIED",
      "ORIGIN_UNAVAILABLE",
      "NO_ACTIVE_RATE_VERSION",
      "AMBIGUOUS_RATE_VERSION",
      "RATE_NOT_FOUND"
    ]) {
      assert.equal(
        deliveryQuoteResponseSchema.safeParse({
          status,
          covered: false,
          zone
        }).success,
        true
      );
    }
  });

  it("rejects unavailable quotes without a zone", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        status: "RATE_NOT_FOUND",
        covered: false
      }).success,
      false
    );
  });

  it("rejects unknown quote statuses", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        status: "UNKNOWN",
        covered: false
      }).success,
      false
    );
  });

  it("rejects unsupported currencies", () => {
    assert.equal(
      deliveryQuoteResponseSchema.safeParse({
        ...success,
        delivery: {
          ...success.delivery,
          currency: "USD"
        }
      }).success,
      false
    );
  });
});

describe("Delivery GeoJSON schemas", () => {
  it("accepts an empty FeatureCollection", () => {
    assert.equal(
      deliveryGeoJsonResponseSchema.safeParse({
        type: "FeatureCollection",
        features: []
      }).success,
      true
    );
  });

  it("rejects an invalid GeoJSON collection type", () => {
    assert.equal(
      deliveryGeoJsonResponseSchema.safeParse({
        type: "GeometryCollection",
        features: []
      }).success,
      false
    );
  });
});

describe("Delivery rates response schemas", () => {
  const rates = {
    rateVersion: {
      version: 1,
      name: "Delivery rates V1",
      currency: "MZN",
      status: "ACTIVE",
      validFrom: null,
      validUntil: null
    },

    originZoneCode: "Z01",

    data: [{
      originZoneCode: "Z01",
      destinationZoneCode: "Z02",
      amount: 200
    }],

    total: 1
  };

  it("accepts a valid active rate collection", () => {
    assert.equal(
      deliveryRatesResponseSchema.safeParse(
        rates
      ).success,
      true
    );
  });

  it("rejects draft rate collections", () => {
    assert.equal(
      deliveryRatesResponseSchema.safeParse({
        ...rates,
        rateVersion: {
          ...rates.rateVersion,
          status: "DRAFT"
        }
      }).success,
      false
    );
  });

  it("rejects invalid validity dates", () => {
    assert.equal(
      deliveryRatesResponseSchema.safeParse({
        ...rates,
        rateVersion: {
          ...rates.rateVersion,
          validFrom: "invalid-date"
        }
      }).success,
      false
    );
  });

  it("rejects negative delivery rates", () => {
    assert.equal(
      deliveryRatesResponseSchema.safeParse({
        ...rates,
        data: [{
          ...rates.data[0],
          amount: -200
        }]
      }).success,
      false
    );
  });
});
