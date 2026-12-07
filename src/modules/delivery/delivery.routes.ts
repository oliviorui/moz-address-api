import type {
  FastifyInstance
} from "fastify";

import {
  withDeliverySnapshot
} from "./delivery.repository.js";

import {
  DeliveryService,
  DEFAULT_DELIVERY_ORIGIN,
  parseRateAmount
} from "./delivery.service.js";

import {
  deliveryQuoteQuerySchema,
  deliveryZoneParamsSchema,
  deliveryZoneResponseSchema,
  deliveryZonesResponseSchema,
  deliveryGeoJsonResponseSchema,
  deliveryRatesResponseSchema,
  deliveryQuoteResponseSchema
} from "./delivery.schemas.js";

import {
  deliveryRouteSchemas
} from "./delivery.openapi.js";

import type {
  DeliveryZoneResponse
} from "./delivery.schemas.js";

import type {
  DeliveryRepository,
  DeliveryZoneRecord
} from "./delivery.types.js";

export interface DeliveryRoutesOptions {
  repository: DeliveryRepository;
  clock?: () => Date;
}

function isPublicZone(
  zone: DeliveryZoneRecord
): boolean {
  return (
    zone.isActive &&
    zone.geometryStatus === "VERIFIED"
  );
}

function serializeZone(
  zone: DeliveryZoneRecord
): DeliveryZoneResponse {
  return deliveryZoneResponseSchema.parse({
    code: zone.code,
    name: zone.name,
    slug: zone.slug,
    description: zone.description,
    color: zone.color,
    geometryVersion: zone.geometryVersion,
    geometryStatus: zone.geometryStatus,
    isActive: zone.isActive
  });
}

export async function deliveryRoutes(
  app: FastifyInstance,
  options: DeliveryRoutesOptions
) {
  const repository = options.repository;

  const clock =
    options.clock ??
    (() => new Date());

  const service = new DeliveryService(
    repository,
    {
      originZoneCode: DEFAULT_DELIVERY_ORIGIN,
      clock
    }
  );

  /*
   * Delivery responses must not be cached.
   * Rates and coverage may change independently
   * of the administrative dataset.
   */
  app.addHook(
    "onRequest",
    async (request, reply) => {
      delete request.headers["if-none-match"];
      delete request.headers["if-modified-since"];

      reply.header(
        "cache-control",
        "no-store"
      );
    }
  );

  app.addHook(
    "onSend",
    async (_request, reply, payload) => {
      reply.removeHeader("etag");

      return payload;
    }
  );

  /*
  * GET /rates
  */
  app.get(
    "/rates",
    {
      schema: deliveryRouteSchemas.rates
    },
    async (_request, reply) => {
      const result = await withDeliverySnapshot(
        repository,
        async (snapshot) => {
          const referenceDate = clock();

          if (
            !Number.isFinite(
              referenceDate.getTime()
            )
          ) {
            throw new RangeError(
              "Invalid reference date."
            );
          }

          const versions =
            await snapshot.listActiveRateVersions(
              referenceDate
            );

          if (versions.length === 0) {
            return {
              statusCode: 503 as const,
              body: {
                error: "NO_ACTIVE_RATE_VERSION",
                message:
                  "No active delivery rate version is available."
              }
            };
          }

          if (versions.length > 1) {
            return {
              statusCode: 503 as const,
              body: {
                error: "AMBIGUOUS_RATE_VERSION",
                message:
                  "Multiple active delivery rate versions were found."
              }
            };
          }

          const version = versions[0]!;

          const zones = await snapshot.listZones();

          const publicZones =
            zones.filter(isPublicZone);

          const publicZoneCodes = new Set(
            publicZones.map((zone) => zone.code)
          );

          if (
            !publicZoneCodes.has(
              DEFAULT_DELIVERY_ORIGIN
            )
          ) {
            return {
              statusCode: 503 as const,
              body: {
                error: "ORIGIN_UNAVAILABLE",
                message:
                  "The reference delivery origin is unavailable."
              }
            };
          }

          const rates = await snapshot.listRates(
            version.id,
            DEFAULT_DELIVERY_ORIGIN
          );

          const data = rates
            .filter((rate) =>
              publicZoneCodes.has(
                rate.destinationZoneCode
              )
            )
            .map((rate) => {
              if (
                rate.versionId !== version.id ||
                rate.originZoneCode !==
                  DEFAULT_DELIVERY_ORIGIN
              ) {
                throw new Error(
                  "Inconsistent delivery rate record."
                );
              }

              return {
                originZoneCode:
                  rate.originZoneCode,

                destinationZoneCode:
                  rate.destinationZoneCode,

                amount:
                  parseRateAmount(rate.amount)
              };
            });

          const ratedZoneCodes = new Set(
            data.map(
              (rate) => rate.destinationZoneCode
            )
          );

          const missingRates = publicZones.filter(
            (zone) =>
              !ratedZoneCodes.has(zone.code)
          );

          if (missingRates.length > 0) {
            return {
              statusCode: 503 as const,
              body: {
                error: "INCOMPLETE_RATE_TABLE",
                message:
                  "Delivery rates are missing for one or more active zones."
              }
            };
          }

          if (
            ratedZoneCodes.size !== data.length
          ) {
            throw new Error(
              "Duplicate delivery rates detected."
            );
          }

          const body =
            deliveryRatesResponseSchema.parse({
              rateVersion: {
                version: version.version,
                name: version.name,
                currency: version.currency,
                status: version.status,

                validFrom:
                  version.validFrom?.toISOString() ??
                  null,

                validUntil:
                  version.validUntil?.toISOString() ??
                  null
              },

              originZoneCode:
                DEFAULT_DELIVERY_ORIGIN,

              data,

              total: data.length
            });

          return {
            statusCode: 200 as const,
            body
          };
        }
      );

      return reply
        .status(result.statusCode)
        .send(result.body);
    }
  );

  /*
  * GET /zones
  */
  app.get(
    "/zones",
    {
      schema: deliveryRouteSchemas.zones
    },
    async () => {
      const zones = await repository.listZones();

      const data = zones
        .filter(isPublicZone)
        .map(serializeZone);

      return deliveryZonesResponseSchema.parse({
        data,
        total: data.length
      });
    }
  );

  /*
   * GET /zones/geojson
   */
  app.get(
    "/zones/geojson",
    {
      schema: deliveryRouteSchemas.geojson
    },
    async (_request, reply) => {
      const zones =
        await repository.listZones();

      const features = zones
        .filter(isPublicZone)
        .map((zone) => ({
          type: "Feature",
          properties: serializeZone(zone),
          geometry: zone.geometry
        }));

      const result =
        deliveryGeoJsonResponseSchema.parse({
          type: "FeatureCollection",
          features
        });

      return reply
        .type("application/geo+json")
        .send(result);
    }
  );

  /*
   * GET /zones/:code
   */
  app.get(
    "/zones/:code",
    {
      schema: deliveryRouteSchemas.zone
    },
    async (request, reply) => {
      const params =
        deliveryZoneParamsSchema.safeParse(
          request.params
        );

      if (!params.success) {
        return reply
          .status(400)
          .send({
            error: "INVALID_ZONE_CODE",

            message:
              "Zone code must be between Z01 and Z12."
          });
      }

      const zone =
        await repository.findZoneByCode(
          params.data.code
        );

      if (!zone || !isPublicZone(zone)) {
        return reply
          .status(404)
          .send({
            error: "DELIVERY_ZONE_NOT_FOUND",

            message:
              "Delivery zone not found."
          });
      }

      return serializeZone(zone);
    }
  );

  /*
   * GET /quote?lat=...&lng=...
   */
  app.get(
    "/quote",
    {
      schema: deliveryRouteSchemas.quote,

      /*
       * Zod remains responsible for validating
       * the original query parameters.
       */
      attachValidation: true,

      validatorCompiler: () => {
        return (data) => ({
          value: data
        });
      }
    },
    async (request, reply) => {
      const query =
        deliveryQuoteQuerySchema.safeParse(
          request.query
        );

      if (!query.success) {
        return reply
          .status(400)
          .send({
            error: "INVALID_COORDINATES",

            message:
              "Valid latitude and longitude are required."
          });
      }

      const result = await service.quote(
        query.data
      );

      const response =
        deliveryQuoteResponseSchema.parse(
          result
        );

      switch (response.status) {
        case "ORIGIN_UNAVAILABLE":
        case "NO_ACTIVE_RATE_VERSION":
        case "AMBIGUOUS_RATE_VERSION":
        case "RATE_NOT_FOUND":
          return reply
            .status(503)
            .send(response);

        default:
          return reply
            .status(200)
            .send(response);
      }
    }
  );
}
