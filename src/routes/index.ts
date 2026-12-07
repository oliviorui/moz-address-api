import type {
  FastifyInstance
} from "fastify";

import {
  prisma
} from "../lib/prisma.js";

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
  env
} from "../config/env.js";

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

export async function registerRoutes(
  app: FastifyInstance,
  options: RegisterRoutesOptions = {}
) {
  /*
   * The data only changes when the database is seeded,
   * so successful responses can be reused by clients.
   */
  app.addHook(
    "onSend",
    async (_request, reply, payload) => {
      if (
        (
          reply.statusCode === 200 ||
          reply.statusCode === 304
        ) &&
        !reply.hasHeader("cache-control")
      ) {
        reply.header(
          "cache-control",
          `public, max-age=${env.CACHE_MAX_AGE_SECONDS}`
        );
      }

      return payload;
    }
  );

  await app.register(
    provinceRoutes,
    {
      prefix: "/provinces"
    }
  );

  await app.register(
    districtRoutes,
    {
      prefix: "/districts"
    }
  );

  await app.register(
    administrativePostRoutes,
    {
      prefix:
        "/administrative-posts"
    }
  );

  await app.register(
    localityRoutes,
    {
      prefix: "/localities"
    }
  );

  await app.register(
    sourceRoutes,
    {
      prefix: "/sources"
    }
  );

  await app.register(
    searchRoutes,
    {
      prefix: "/search"
    }
  );

  await app.register(
    treeRoutes,
    {
      prefix: "/tree"
    }
  );

  await app.register(
    coverageRoutes,
    {
      prefix: "/coverage"
    }
  );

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
