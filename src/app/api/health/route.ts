import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbConnected = false;
  let dbLatencyMs = 0;

  try {
    const queryStart = performance.now();
    await prisma.$queryRaw`SELECT 1`;
    dbLatencyMs = Math.round((performance.now() - queryStart) * 100) / 100;
    dbConnected = true;
  } catch {
    dbConnected = false;
    dbLatencyMs = Math.round(Date.now() - startedAt);
  }

  const mem = process.memoryUsage();
  const payload = {
    status: dbConnected ? "healthy" : "degraded",
    database: {
      connected: dbConnected,
      latencyMs: dbLatencyMs,
    },
    uptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    memory: {
      rssMB: Math.round((mem.rss / 1024 / 1024) * 100) / 100,
      heapTotalMB: Math.round((mem.heapTotal / 1024 / 1024) * 100) / 100,
      heapUsedMB: Math.round((mem.heapUsed / 1024 / 1024) * 100) / 100,
      externalMB: Math.round((mem.external / 1024 / 1024) * 100) / 100,
    },
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(payload, { status: dbConnected ? 200 : 503 });
}
