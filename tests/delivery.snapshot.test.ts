import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  withDeliverySnapshot
} from "../src/modules/delivery/delivery.repository.js";

import {
  DeliveryService
} from "../src/modules/delivery/delivery.service.js";

import type {
  DeliveryRepository,
  DeliveryZoneRecord
} from "../src/modules/delivery/delivery.types.js";

const zone: DeliveryZoneRecord = {
  code: "Z01",
  name: "Maputo Central",
  slug: "z01-maputo-central",
  description: null,
  color: null,
  geometryVersion: 1,
  geometryStatus: "VERIFIED",
  isActive: true,

  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [32, -26],
        [33, -26],
        [33, -25],
        [32, -25],
        [32, -26]
      ]
    ]
  }
};

function createRepository(): DeliveryRepository {
  return {
    async listZones() {
      return [zone];
    },

    async findZoneByCode(code) {
      return code === zone.code ? zone : null;
    },

    async listActiveRateVersions() {
      return [
        {
          id: "version-1",
          version: 1,
          name: "Delivery rates V1",
          currency: "MZN",
          status: "ACTIVE",
          validFrom: null,
          validUntil: null
        }
      ];
    },

    async findRate() {
      return {
        id: "rate-1",
        versionId: "version-1",
        originZoneCode: "Z01",
        destinationZoneCode: "Z01",
        amount: "100.00"
      };
    },

    async listRates() {
      return [];
    }
  };
}

describe("Delivery snapshot consistency", () => {
  it("supports repositories without transactions", async () => {
    const repository = createRepository();

    const result = await withDeliverySnapshot(
      repository,
      (snapshot) => snapshot.listZones()
    );

    assert.equal(result.length, 1);
  });

  it("uses the transaction-scoped repository", async () => {
    const repository = createRepository();
    const snapshot = createRepository();

    let snapshotCalls = 0;

    repository.withSnapshot = async (operation) => {
      snapshotCalls++;

      return operation(snapshot);
    };

    repository.listZones = async () => {
      throw new Error(
        "Root repository must not be queried."
      );
    };

    repository.listActiveRateVersions = async () => {
      throw new Error(
        "Root repository must not be queried."
      );
    };

    repository.findRate = async () => {
      throw new Error(
        "Root repository must not be queried."
      );
    };

    const service = new DeliveryService(
      repository
    );

    const result = await service.quote({
      lat: -25.5,
      lng: 32.5
    });

    assert.equal(snapshotCalls, 1);
    assert.equal(result.status, "COVERED");

    if (result.status !== "COVERED") {
      assert.fail("Expected a covered quote.");
    }

    assert.equal(result.delivery.amount, 100);
    assert.equal(result.delivery.currency, "MZN");
    assert.equal(result.delivery.rateVersion, 1);
  });

  it("propagates transaction failures", async () => {
    const repository = createRepository();

    repository.withSnapshot = async () => {
      throw new Error("Transaction failed.");
    };

    const service = new DeliveryService(
      repository
    );

    await assert.rejects(
      service.quote({
        lat: -25.5,
        lng: 32.5
      }),
      /Transaction failed/
    );
  });

  it("validates coordinates before opening a snapshot", async () => {
    const repository = createRepository();

    let snapshotCalls = 0;

    repository.withSnapshot = async (operation) => {
      snapshotCalls++;

      return operation(repository);
    };

    const service = new DeliveryService(
      repository
    );

    await assert.rejects(
      service.quote({
        lat: 999,
        lng: 32.5
      })
    );

    assert.equal(snapshotCalls, 0);
  });

  it("rejects unsupported rate currencies", async () => {
    const repository = createRepository();

    const versions =
      await repository.listActiveRateVersions(
        new Date()
      );

    repository.listActiveRateVersions = async () =>
      versions.map((version) => ({
        ...version,
        currency: "USD"
      }));

    const service = new DeliveryService(
      repository
    );

    await assert.rejects(
      service.quote({
        lat: -25.5,
        lng: 32.5
      }),
      /Invalid active delivery rate version/
    );
  });
});
