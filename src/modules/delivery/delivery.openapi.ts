import { z } from "zod";

import type {
  FastifySchema
} from "fastify";

import {
  deliveryZoneResponseSchema,
  deliveryZonesResponseSchema,
  deliveryGeoJsonResponseSchema,
  deliveryRatesResponseSchema,
  deliveryQuoteResponseSchema
} from "./delivery.schemas.js";

const errorResponse = {
  type: "object",

  properties: {
    error: {
      type: "string"
    },

    message: {
      type: "string"
    }
  },

  required: [
    "error",
    "message"
  ],

  additionalProperties: true
} as const;

function responseSchema(schema: z.ZodType) {
  return z.toJSONSchema(schema, {
    target: "draft-7",
    unrepresentable: "throw"
  });
}

export const deliveryRouteSchemas = {
  zones: {
    tags: ["Delivery"],

    summary: "List delivery zones",

    description:
      "Returns active and geographically verified delivery zones.",

    response: {
      200: responseSchema(
        deliveryZonesResponseSchema
      ),

      500: errorResponse
    }
  },

  geojson: {
    tags: ["Delivery"],

    summary: "Get delivery zones as GeoJSON",

    description:
      "Returns verified delivery polygons in WGS84 longitude/latitude coordinates.",

    response: {
      200: responseSchema(
        deliveryGeoJsonResponseSchema
      ),

      500: errorResponse
    }
  },

  zone: {
    tags: ["Delivery"],

    summary: "Get a delivery zone",

    description:
      "Returns one active and verified delivery zone by code.",

    params: {
      type: "object",

      properties: {
        code: {
          type: "string",

          description:
            "Delivery zone code between Z01 and Z12.",

          examples: ["Z01"]
        }
      },

      required: ["code"]
    },

    response: {
      200: responseSchema(
        deliveryZoneResponseSchema
      ),

      400: errorResponse,
      404: errorResponse,
      500: errorResponse
    }
  },

  rates: {
    tags: ["Delivery"],

    summary: "List current delivery rates",

    description:
      "Returns currently valid delivery rates in MZN from the reference origin Z01.",

    response: {
      200: responseSchema(
        deliveryRatesResponseSchema
      ),

      503: errorResponse,
      500: errorResponse
    }
  },

  quote: {
    tags: ["Delivery"],

    summary: "Calculate a delivery quote",

    description:
      "Resolves GPS coordinates against delivery polygons and returns the applicable delivery rate. Covered is true only when a valid quote is available.",

    querystring: {
      type: "object",

      properties: {
        lat: {
          type: "string",

          description:
            "Latitude between -90 and 90.",

          examples: ["-25.965"]
        },

        lng: {
          type: "string",

          description:
            "Longitude between -180 and 180.",

          examples: ["32.583"]
        }
      },

      required: [
        "lat",
        "lng"
      ]
    },

    response: {
      200: responseSchema(
        deliveryQuoteResponseSchema
      ),

      400: errorResponse,

      503: responseSchema(
        deliveryQuoteResponseSchema
      ),

      500: errorResponse
    }
  }
} satisfies Record<string, FastifySchema>;
