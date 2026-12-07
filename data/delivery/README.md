# Delivery dataset V1

## Overview

The delivery dataset defines 12 custom logistics zones
across the Greater Maputo area.

These zones are independent of official administrative
boundaries and are intended for zone-based delivery pricing.

## Canonical files

| File | Description |
| --- | --- |
| `zones.geojson` | Canonical delivery zone geometries |
| `rates.json` | Version 1 delivery rate table |

## Coordinate reference system

- WGS84 (EPSG:4326).
- GeoJSON coordinate order: longitude, latitude.
- Supported geometries: Polygon and MultiPolygon.

## Rate configuration

- Currency: MZN.
- Reference origin: Z01 (Maputo Central).
- Rate version: 1.
- Destinations: 12.
- Minimum rate: 100 MZN.
- Maximum rate: 400 MZN.

## Geographic validation

The corrected dataset contains 12 valid geometries.

Residual overlap measured by the activation validator:
approximately 0.0000001375 square meters.

Shared boundaries may still produce ambiguous matches.
Uncovered areas are intentionally preserved.

Zone names do not represent exhaustive lists of neighborhoods.

## Production activation

The initial production activation was completed on
2026-12-07 at 15:35:16 UTC.

Verified production state:

- 12 active delivery zones.
- 12 verified geometries.
- One active rate version.
- 12 delivery rates.
- Currency: MZN.

Z01 retains geometry version 1.
The remaining 11 zones use geometry version 2.

The canonical files retain their draft metadata because
verification and activation are controlled database operations.

Geographic approval is project-specific and does not
constitute official administrative certification.

## Validation

```bash
npm run data:validate:delivery
npm run test:delivery
```

## Initial database setup

For a new, inactive installation only:

```bash
npm run db:deploy
npm run db:seed:delivery
```

## Activation dry-run

For an inactive delivery installation:

```bash
npm run db:activate:delivery:dry-run
```

The dry-run validates the dataset and database state
without modifying database records.

## Controlled activation

After reviewing the geographic boundaries and confirming
the target database:

```bash
npm run db:activate:delivery -- --approve-geography --confirm-production
```

Activation creates a local pre-activation backup and
updates the delivery records in a single transaction.

Local backups do not replace complete database backups.

Do not run the activation or delivery seed commands
against an already active installation.

## Verify active delivery data

```bash
npm run db:verify:delivery:active
```

This verification is read-only.

## Limitations

- Zone-based pricing rather than distance-based pricing.
- One reference origin in the initial rate table.
- No neighborhood-to-zone mapping.
- No automatic routing or travel-time calculation.
- Geographic coverage depends on the configured polygons.
