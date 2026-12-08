
import type {
  FastifyInstance
} from "fastify";

import {
  prisma
} from "../lib/prisma.js";

import {
  getCacheControl,
  type CachePolicy
} from "../config/cache.js";

import {
  deliveryRoutes
} from "../modules/delivery/delivery.routes.js";

import {
  PrismaDeliveryRepository
} from "../modules/delivery/delivery.repository.js";

import type {
  DeliveryRepository
} from "../modules/delivery/delivery.types.js";

import {
  provinceRoutes
} from "../modules/provinces/province.routes.js";

import {
  districtRoutes
} from "../modules/districts/district.routes.js";

import {
  administrativePostRoutes
} from "../modules/administrative-posts/administrative-post.routes.js";

import {
  localityRoutes
} from "../modules/localities/locality.routes.js";

import {
  sourceRoutes
} from "../modules/sources/source.routes.js";

import {
  searchRoutes
} from "../modules/search/search.routes.js";

import {
  treeRoutes
} from "../modules/tree/tree.routes.js";

import {
  coverageRoutes
} from "../modules/coverage/coverage.routes.js";

export interface RegisterRoutesOptions {
  deliveryRepository?: DeliveryRepository;
}

function registerCachePolicy(
  app: FastifyInstance,
  policy: CachePolicy
) {
  app.addHook(
    "onSend",
    async (_request, reply, payload) => {
      if (
        reply.statusCode >= 400
      ) {
        reply.header(
          "cache-control",
          "no-store"
        );

        reply.removeHeader("etag");

        return payload;
      }

      if (
        (
          reply.statusCode === 200 ||
          reply.statusCode === 304
        ) &&
        !reply.hasHeader("cache-control")
      ) {
        reply.header(
          "cache-control",
          getCacheControl(policy)
        );
      }

      return payload;
    }
  );
}

export async function registerRoutes(
  app: FastifyInstance,
  options: RegisterRoutesOptions = {}
) {
  /*
   * Stable administrative data.
   */
  await app.register(
    async function administrativeRoutes(instance) {
      registerCachePolicy(
        instance,
        "administrative"
      );

      await instance.register(
        provinceRoutes,
        {
          prefix: "/provinces"
        }
      );

      await instance.register(
        districtRoutes,
        {
          prefix: "/districts"
        }
      );

      await instance.register(
        administrativePostRoutes,
        {
          prefix: "/administrative-posts"
        }
      );

      await instance.register(
        localityRoutes,
        {
          prefix: "/localities"
        }
      );

      await instance.register(
        sourceRoutes,
        {
          prefix: "/sources"
        }
      );

      await instance.register(
        treeRoutes,
        {
          prefix: "/tree"
        }
      );
    }
  );

  /*
   * Search and administrative coverage.
   */
  await app.register(
    async function discoveryRoutes(instance) {
      registerCachePolicy(
        instance,
        "search"
      );

      await instance.register(
        searchRoutes,
        {
          prefix: "/search"
        }
      );

      await instance.register(
        coverageRoutes,
        {
          prefix: "/coverage"
        }
      );
    }
  );

  /*
   * Operational delivery data.
   *
   * Delivery routes manage their own no-store
   * policy and conditional request protection.
   */
  await app.register(
    deliveryRoutes,
    {
      prefix: "/delivery",

      repository:
        options.deliveryRepository ??
        new PrismaDeliveryRepository(prisma)
    }
  );
}
