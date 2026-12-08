import assert from "node:assert/strict";

import {
  describe,
  it
} from "node:test";

import {
  createSingleFlight
} from "../src/lib/single-flight.js";

describe("Single Flight", () => {
  it("shares concurrent operations", async () => {
    let calls = 0;

    const execute = createSingleFlight(async () => {
      calls += 1;

      return 42;
    });

    const first = execute();
    const second = execute();
    const third = execute();

    assert.equal(first, second);
    assert.equal(second, third);

    const results = await Promise.all([
      first,
      second,
      third
    ]);

    assert.deepEqual(results, [42, 42, 42]);
    assert.equal(calls, 1);
  });

  it("does not cache completed operations", async () => {
    let calls = 0;

    const execute = createSingleFlight(async () => {
      calls += 1;

      return calls;
    });

    assert.equal(await execute(), 1);
    assert.equal(await execute(), 2);
    assert.equal(calls, 2);
  });

  it("allows another attempt after failure", async () => {
    let calls = 0;

    const execute = createSingleFlight(async () => {
      calls += 1;

      if (calls === 1) {
        throw new Error("Temporary failure");
      }

      return "ok";
    });

    await assert.rejects(
      execute(),
      /Temporary failure/
    );

    assert.equal(await execute(), "ok");
    assert.equal(calls, 2);
  });

  it("shares failures between concurrent callers", async () => {
    let calls = 0;

    const execute = createSingleFlight(async () => {
      calls += 1;

      throw new Error("Database unavailable");
    });

    const results = await Promise.allSettled([
      execute(),
      execute(),
      execute()
    ]);

    assert.equal(calls, 1);

    for (const result of results) {
      assert.equal(result.status, "rejected");
    }
  });

  it("recovers from synchronous exceptions", async () => {
    let calls = 0;

    const execute = createSingleFlight(() => {
      calls += 1;

      if (calls === 1) {
        throw new Error("Unexpected failure");
      }

      return Promise.resolve("ok");
    });

    await assert.rejects(
      execute(),
      /Unexpected failure/
    );

    assert.equal(await execute(), "ok");
    assert.equal(calls, 2);
  });
});
