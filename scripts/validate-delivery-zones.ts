import { intersect } from "@turf/intersect";
import { area } from "@turf/area";
import { booleanValid } from "@turf/boolean-valid";
import { feature, featureCollection } from "@turf/helpers";

import {
  loadDeliveryData
} from "../src/modules/delivery/delivery.data.js";

function main() {
  const { zones, rates } = loadDeliveryData();

  console.log("\nValidating delivery dataset...\n");

  const features = zones.features.map((zone) =>
    feature(zone.geometry, zone.properties)
  );

  let totalOverlapArea = 0;
  let overlapCount = 0;

  for (const zone of features) {
    const code = zone.properties.code;

    if (!booleanValid(zone)) {
      throw new Error(`Invalid geometry: ${code}`);
    }

    const zoneArea = area(zone);

    if (!Number.isFinite(zoneArea) || zoneArea <= 0) {
      throw new Error(`Invalid area: ${code}`);
    }

    console.log(
      `OK ${code} - ${zone.properties.name} - ` +
      `${(zoneArea / 1_000_000).toFixed(2)} km²`
    );
  }

  console.log("\nChecking zone overlaps...\n");

  for (let i = 0; i < features.length; i++) {
    for (let j = i + 1; j < features.length; j++) {
      const first = features[i]!;
      const second = features[j]!;

      const intersection = intersect(
        featureCollection([first, second])
      );

      if (!intersection) {
        continue;
      }

      const overlapArea = area(intersection);

      if (overlapArea <= 0) {
        continue;
      }

      overlapCount++;
      totalOverlapArea += overlapArea;

      console.warn(
        `WARNING ${first.properties.code} / ` +
        `${second.properties.code}: ` +
        `${overlapArea.toFixed(2)} m²`
      );
    }
  }

  console.log("\nDelivery validation summary:");
  console.log(`Zones: ${zones.features.length}`);
  console.log(`Rates: ${rates.rates.length}`);
  console.log(`Rate version: ${rates.version}`);
  console.log(`Currency: ${rates.currency}`);
  console.log(`Origin: ${rates.originZoneCode}`);
  console.log(`Overlaps: ${overlapCount}`);
  console.log(
    `Total pairwise overlap: ${totalOverlapArea.toFixed(2)} m²`
  );

  console.log("\nGeometry status: DRAFT_UNVERIFIED");
  console.log("Production coverage: NOT APPROVED");

  console.log("\nDelivery dataset validation completed.");
}

try {
  main();
} catch (error) {
  console.error("Delivery validation failed:", error);
  process.exitCode = 1;
}
