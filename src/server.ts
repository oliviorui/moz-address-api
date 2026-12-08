import { performance } from "node:perf_hooks";

import { buildApp } from "./app.js";
import { env } from "./config/env.js";
import { closeDatabase } from "./lib/prisma.js";

const initializationStartedAt = performance.now();

const app = buildApp();

const appBuildDurationMs =
  performance.now() - initializationStartedAt;

async function shutdown(signal: NodeJS.Signals) {
  app.log.info(`Received ${signal}, shutting down.`);

  try {
    await app.close();
    await closeDatabase();
  } catch (error) {
    app.log.error(error);
    process.exitCode = 1;
  }
}

async function start() {
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  try {
    const readyStartedAt = performance.now();

    await app.ready();

    const appReadyDurationMs =
      performance.now() - readyStartedAt;

    const listenStartedAt = performance.now();

    await app.listen({
      host: env.HOST,
      port: env.PORT
    });

    const listenDurationMs =
      performance.now() - listenStartedAt;

    app.log.info(
      {
        appBuildDurationMs:
          Math.round(appBuildDurationMs),

        appReadyDurationMs:
          Math.round(appReadyDurationMs),

        listenDurationMs:
          Math.round(listenDurationMs),

        initializationDurationMs:
          Math.round(
            performance.now() - initializationStartedAt
          ),

        processUptimeMs:
          Math.round(process.uptime() * 1000),

        nodeVersion: process.version,

        environment: env.NODE_ENV
      },
      "API startup completed"
    );

    app.log.info(
      `moz-address-api running on http://localhost:${env.PORT}`
    );
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

start();
