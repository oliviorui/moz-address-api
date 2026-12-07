import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const zoneCodeSchema = z.string().regex(/^Z(0[1-9]|1[0-2])$/);

const positionSchema = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90)
]);

const ringSchema = z
  .array(positionSchema)
  .min(4)
  .refine((ring) => {
    const first = ring[0]!;
    const last = ring[ring.length - 1]!;

    return first[0] === last[0] && first[1] === last[1];
  }, "Polygon ring must be closed.");

const polygonSchema = z.object({
  type: z.literal("Polygon"),
  coordinates: z.array(ringSchema).min(1)
});

const multiPolygonSchema = z.object({
  type: z.literal("MultiPolygon"),
  coordinates: z.array(z.array(ringSchema).min(1)).min(1)
});

export const deliveryGeometrySchema = z.discriminatedUnion(
  "type",
  [polygonSchema, multiPolygonSchema]
);

export const deliveryZonesSchema = z.object({
  type: z.literal("FeatureCollection"),

  features: z.array(
    z.object({
      type: z.literal("Feature"),

      properties: z.object({
        code: zoneCodeSchema,
        name: z.string().trim().min(1),
        status: z.literal("DRAFT_UNVERIFIED"),
        description: z.string().optional(),
        stroke: z.string().optional(),
        fill: z.string().optional()
      }).passthrough(),

      geometry: deliveryGeometrySchema
    })
  ).length(12)
});

export const deliveryRatesSchema = z.object({
  version: z.literal(1),
  currency: z.literal("MZN"),
  originZoneCode: z.literal("Z01"),

  rates: z.array(
    z.object({
      zoneCode: zoneCodeSchema,
      amount: z
      .number()
      .int()
      .positive()
      .max(9_999_999_999)
    })
  ).length(12)
});

export type DeliveryZones = z.infer<
  typeof deliveryZonesSchema
>;

export type DeliveryRates = z.infer<
  typeof deliveryRatesSchema
>;

export function validateDeliveryData(
  zonesInput: unknown,
  ratesInput: unknown
) {
  const zones = deliveryZonesSchema.parse(zonesInput);
  const rates = deliveryRatesSchema.parse(ratesInput);

  const zoneCodes = new Set(
    zones.features.map((zone) => zone.properties.code)
  );

  const rateCodes = new Set(
    rates.rates.map((rate) => rate.zoneCode)
  );

  if (zoneCodes.size !== zones.features.length) {
    throw new Error("Duplicate delivery zone codes.");
  }

  if (rateCodes.size !== rates.rates.length) {
    throw new Error("Duplicate delivery rate codes.");
  }

  if (!zoneCodes.has(rates.originZoneCode)) {
    throw new Error("Delivery origin zone does not exist.");
  }

  for (const code of zoneCodes) {
    if (!rateCodes.has(code)) {
      throw new Error(`Missing delivery rate for ${code}.`);
    }
  }

  for (const code of rateCodes) {
    if (!zoneCodes.has(code)) {
      throw new Error(`Unknown delivery zone: ${code}.`);
    }
  }

  return { zones, rates };
}

export function loadDeliveryData(
  directory = resolve(process.cwd(), "data/delivery")
) {
  const zones: unknown = JSON.parse(
    readFileSync(resolve(directory, "zones.geojson"), "utf8")
  );

  const rates: unknown = JSON.parse(
    readFileSync(resolve(directory, "rates.json"), "utf8")
  );

  return validateDeliveryData(zones, rates);
}

export function createDeliveryZoneSlug(
  code: string,
  name: string
): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${code.toLowerCase()}-${slug}`;
}
