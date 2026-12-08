
import {
  describe,
  it
} from "node:test";

import assert from "node:assert/strict";

import {
  createPublicCacheControl,
  getCacheControl
} from "../src/config/cache.js";

describe("HTTP cache policy", () => {
  it("creates administrative cache directives", () => {
    assert.equal(
      createPublicCacheControl(86400, 604800),
      "public, max-age=86400, stale-while-revalidate=604800"
    );
  });

  it("creates search cache directives", () => {
    assert.equal(
      createPublicCacheControl(3600, 86400),
      "public, max-age=3600, stale-while-revalidate=86400"
    );
  });

  it("omits stale revalidation when disabled", () => {
    assert.equal(
      createPublicCacheControl(3600, 0),
      "public, max-age=3600"
    );
  });

  it("disables storage when max age is zero", () => {
    assert.equal(
      createPublicCacheControl(0, 604800),
      "no-store"
    );
  });

  it("returns no-store for operational data", () => {
    assert.equal(
      getCacheControl("no-store"),
      "no-store"
    );
  });

  it("rejects negative max age", () => {
    assert.throws(
      () => createPublicCacheControl(-1, 3600),
      RangeError
    );
  });

  it("rejects negative stale duration", () => {
    assert.throws(
      () => createPublicCacheControl(3600, -1),
      RangeError
    );
  });

  it("rejects fractional durations", () => {
    assert.throws(
      () => createPublicCacheControl(1.5, 3600),
      RangeError
    );
  });

  it("rejects non-finite durations", () => {
    assert.throws(
      () => createPublicCacheControl(Infinity, 3600),
      RangeError
    );
  });

  it("rejects unsafe integer durations", () => {
    assert.throws(
      () => createPublicCacheControl(
        Number.MAX_SAFE_INTEGER + 1,
        3600
      ),
      RangeError
    );
  });
});
