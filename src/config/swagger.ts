import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";

import type {
  FastifyInstance
} from "fastify";

import fastifyPlugin from "fastify-plugin";

import packageJson from "../../package.json" with {
  type: "json"
};

async function swaggerPlugin(
  app: FastifyInstance
) {
  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",

      info: {
        title: "Moz Address API",
        version: packageJson.version,

        description:
          "Open-source REST API for Mozambique's administrative divisions, including provinces, districts, administrative posts, localities and neighborhoods.",

        license: {
          name: "MIT"
        }
      },

      servers: [
        {
          url: "/",
          description:
            "Current server"
        }
      ],

      tags: [
        {
          name: "System",
          description:
            "API metadata and health endpoints."
        },
        {
          name: "Coverage",
          description:
            "Dataset completeness and verified coverage."
        },
        {
          name: "Search",
          description:
            "Global search across administrative divisions."
        },
        {
          name: "Tree",
          description:
            "Hierarchical representation of Mozambique's administrative divisions."
        },
        {
          name: "Provinces",
          description:
            "Provinces and Maputo City."
        },
        {
          name: "Districts",
          description:
            "Districts and municipal districts."
        },
        {
          name:
            "Administrative Posts",
          description:
            "Administrative posts."
        },
        {
          name: "Localities",
          description:
            "Localities and neighborhoods."
        },
        {
          name: "Sources",
          description:
            "Dataset source metadata."
        },
        {
          name: "Delivery",

          description:
            "Verified delivery zones, geographic coverage, current delivery rates and GPS-based delivery quotes."
        }
      ]
    }
  });

  await app.register(swaggerUi, {
    routePrefix: "/docs",

    uiConfig: {
      docExpansion: "list",
      deepLinking: true
    },

    staticCSP: true
  });
}

/*
 * Without fastify-plugin the Swagger hooks stay
 * encapsulated and never see the API routes,
 * leaving the OpenAPI document empty.
 */
export const registerSwagger =
  fastifyPlugin(swaggerPlugin);
