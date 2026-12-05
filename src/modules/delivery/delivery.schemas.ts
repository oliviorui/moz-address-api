import { z } from "zod";

import {
  deliveryGeometrySchema
} from "./delivery.data.js";

export const deliveryZoneCodeSchema = z
  .string()
  .regex(/^Z(0[1-9]|1[0-2])$/);

export const deliveryCurrencySchema =
  z.literal("MZN");

export const deliveryAmountSchema = z
  .number()
  .positive()
  .max(9999999999.99)
  .refine(
    (value) =>
      Math.abs(
        value * 100 - Math.round(value * 100)
      ) < 0.001,
    {
      message: "Amount must have at most two decimal places."
    }
  );

function coordinateSchema(
  min: number,
  max: number
) {
  return z
    .union([
      z.number(),
      z.string()
        .trim()
        .regex(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/)
        .transform(Number)
    ])
    .pipe(
      z.number()
        .finite()
        .min(min)
        .max(max)
    );
}

export const deliveryQuoteQuerySchema = z
  .object({
    lat: coordinateSchema(-90, 90),
    lng: coordinateSchema(-180, 180)
  })
  .strict();

export const deliveryZoneParamsSchema = z
  .object({
    code: deliveryZoneCodeSchema
  })
  .strict();

export const deliveryZoneSummarySchema = z.object({
  code: deliveryZoneCodeSchema,
  name: z.string().min(1)
});

export const deliveryZoneResponseSchema =
  deliveryZoneSummarySchema.extend({
    slug: z.string().min(1),
    description: z.string().nullable(),
    color: z.string().nullable(),
    geometryVersion: z.number().int().positive(),
    geometryStatus: z.literal("VERIFIED"),
    isActive: z.literal(true)
  });

export const deliveryZonesResponseSchema = z.object({
  data: z.array(deliveryZoneResponseSchema),
  total: z.number().int().nonnegative()
});

export const deliveryZoneFeatureSchema = z.object({
  type: z.literal("Feature"),

  properties: deliveryZoneResponseSchema,

  geometry: deliveryGeometrySchema
});

export const deliveryGeoJsonResponseSchema = z.object({
  type: z.literal("FeatureCollection"),

  features: z.array(
    deliveryZoneFeatureSchema
  )
});

export const deliveryRateResponseSchema = z.object({
  originZoneCode: deliveryZoneCodeSchema,
  destinationZoneCode: deliveryZoneCodeSchema,
  amount: deliveryAmountSchema
});

export const deliveryRateVersionResponseSchema =
  z.object({
    version: z.number().int().positive(),
    name: z.string().min(1),
    currency: deliveryCurrencySchema,
    status: z.literal("ACTIVE"),
    validFrom: z.iso.datetime().nullable(),
    validUntil: z.iso.datetime().nullable()
  });

export const deliveryRatesResponseSchema = z.object({
  rateVersion: deliveryRateVersionResponseSchema,
  originZoneCode: deliveryZoneCodeSchema,
  data: z.array(deliveryRateResponseSchema),
  total: z.number().int().nonnegative()
});

export const deliveryQuoteDetailsSchema = z.object({
  amount: deliveryAmountSchema,
  currency: deliveryCurrencySchema,
  rateVersion: z.number().int().positive(),
  originZoneCode: deliveryZoneCodeSchema
});

export const deliveryQuoteSuccessSchema = z
  .object({
    status: z.literal("COVERED"),
    covered: z.literal(true),
    zone: deliveryZoneSummarySchema,
    delivery: deliveryQuoteDetailsSchema
  })
  .strict();

export const deliveryQuoteFailureStatusSchema = z.enum([
  "OUTSIDE_COVERAGE",
  "AMBIGUOUS_ZONE",
  "ZONE_INACTIVE",
  "ZONE_UNVERIFIED",
  "ORIGIN_UNAVAILABLE",
  "NO_ACTIVE_RATE_VERSION",
  "AMBIGUOUS_RATE_VERSION",
  "RATE_NOT_FOUND"
]);

const outsideCoverageSchema = z
  .object({
    status: z.literal("OUTSIDE_COVERAGE"),
    covered: z.literal(false)
  })
  .strict();

const ambiguousZoneSchema = z
  .object({
    status: z.literal("AMBIGUOUS_ZONE"),
    covered: z.literal(false),
    zones: z.array(
      deliveryZoneSummarySchema
    ).min(2)
  })
  .strict();

const unavailableZoneSchema = z
  .object({
    status: z.enum([
      "ZONE_INACTIVE",
      "ZONE_UNVERIFIED",
      "ORIGIN_UNAVAILABLE",
      "NO_ACTIVE_RATE_VERSION",
      "AMBIGUOUS_RATE_VERSION",
      "RATE_NOT_FOUND"
    ]),

    covered: z.literal(false),

    zone: deliveryZoneSummarySchema
  })
  .strict();

export const deliveryQuoteFailureSchema =
  z.discriminatedUnion("status", [
    outsideCoverageSchema,
    ambiguousZoneSchema,
    unavailableZoneSchema
  ]);

export const deliveryQuoteResponseSchema =
  z.discriminatedUnion("status", [
    deliveryQuoteSuccessSchema,
    outsideCoverageSchema,
    ambiguousZoneSchema,
    unavailableZoneSchema
  ]);

export type DeliveryQuoteQuery = z.infer<
  typeof deliveryQuoteQuerySchema
>;

export type DeliveryZoneParams = z.infer<
  typeof deliveryZoneParamsSchema
>;

export type DeliveryZoneResponse = z.infer<
  typeof deliveryZoneResponseSchema
>;

export type DeliveryZonesResponse = z.infer<
  typeof deliveryZonesResponseSchema
>;

export type DeliveryGeoJsonResponse = z.infer<
  typeof deliveryGeoJsonResponseSchema
>;

export type DeliveryRatesResponse = z.infer<
  typeof deliveryRatesResponseSchema
>;

export type DeliveryQuoteResponse = z.infer<
  typeof deliveryQuoteResponseSchema
>;
