import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  loadDeliveryData,
  validateDeliveryData,
  createDeliveryZoneSlug
} from "../src/modules/delivery/delivery.data.js";

describe("Delivery dataset", () => {
  it("loads exactly 12 delivery zones", () => {
    const { zones } = loadDeliveryData();

    assert.equal(zones.features.length, 12);
  });

  it("loads exactly 12 delivery rates", () => {
    const { rates } = loadDeliveryData();

    assert.equal(rates.rates.length, 12);
  });

  it("uses MZN currency", () => {
    const { rates } = loadDeliveryData();

    assert.equal(rates.currency, "MZN");
  });

  it("uses Z01 as the reference origin", () => {
    const { rates } = loadDeliveryData();

    assert.equal(rates.originZoneCode, "Z01");
  });

  it("uses rate version 1", () => {
    const { rates } = loadDeliveryData();

    assert.equal(rates.version, 1);
  });

  it("keeps all geometries unverified", () => {
    const { zones } = loadDeliveryData();

    for (const zone of zones.features) {
      assert.equal(
        zone.properties.status,
        "DRAFT_UNVERIFIED"
      );
    }
  });

  it("rejects duplicate zone codes", () => {
    const { zones, rates } = loadDeliveryData();

    zones.features[1]!.properties.code =
      zones.features[0]!.properties.code;

    assert.throws(
      () => validateDeliveryData(zones, rates),
      /Duplicate delivery zone codes/
    );
  });

  it("rejects duplicate rate codes", () => {
    const { zones, rates } = loadDeliveryData();

    rates.rates[1]!.zoneCode =
      rates.rates[0]!.zoneCode;

    assert.throws(
      () => validateDeliveryData(zones, rates),
      /Duplicate delivery rate codes/
    );
  });

  it("rejects missing rates", () => {
    const { zones, rates } = loadDeliveryData();

    rates.rates.pop();

    assert.throws(
      () => validateDeliveryData(zones, rates)
    );
  });

  it("rejects negative delivery rates", () => {
    const { zones, rates } = loadDeliveryData();

    rates.rates[0]!.amount = -100;

    assert.throws(
      () => validateDeliveryData(zones, rates)
    );
  });

  it("rejects invalid coordinates", () => {
    const { zones, rates } = loadDeliveryData();

    zones.features[0]!.geometry = {
      type: "Polygon",
      coordinates: [[
        [200, -25],
        [201, -25],
        [201, -26],
        [200, -25]
      ]]
    };

    assert.throws(
      () => validateDeliveryData(zones, rates)
    );
  });

  it("rejects unclosed polygon rings", () => {
    const { zones, rates } = loadDeliveryData();

    zones.features[0]!.geometry = {
      type: "Polygon",
      coordinates: [[
        [32, -25],
        [33, -25],
        [33, -26],
        [32, -26]
      ]]
    };

    assert.throws(
      () => validateDeliveryData(zones, rates)
    );
  });

  it("preserves the approved V1 prices", () => {
    const { rates } = loadDeliveryData();

    const expected = {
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

    const actual = Object.fromEntries(
      rates.rates.map((rate) => [
        rate.zoneCode,
        rate.amount
      ])
    );

    assert.deepEqual(actual, expected);
  });

  it("generates stable zone slugs", () => {
    assert.equal(
      createDeliveryZoneSlug("Z02", "São Dâmaso / Machava"),
      "z02-sao-damaso-machava"
    );
  });
});
