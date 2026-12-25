/** Shared verified TLS and pool settings for the app and maintenance scripts. */
export function getDatabaseOptions(
  connectionString: string,
  overrides: { max?: number } = {}
) {
  let hostname: string;
  let query: URLSearchParams;
  try {
    const databaseUrl = new URL(connectionString);
    if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
      throw new Error("invalid protocol");
    }
    query = databaseUrl.searchParams;
    hostname = databaseUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    throw new Error("DATABASE_URL must be a valid Postgres URL");
  }

  // postgres.js applies URL session settings after connection options.
  if (process.env.DATABASE_READ_ONLY === "true" && (query.has("default_transaction_read_only") || query.has("options"))) {
    throw new Error("Read-only databases cannot override session settings in the URL");
  }
  const loopback = ["localhost", "127.0.0.1", "::1"].includes(hostname);
  const allowLocalPlaintext = loopback && ["development", "test"].includes(process.env.NODE_ENV || "");
  const sslMode = process.env.DATABASE_SSL_MODE;
  if (sslMode !== undefined && !["verify-full", "prefer", "disable"].includes(sslMode)) {
    throw new Error("DATABASE_SSL_MODE must be verify-full, prefer, or disable");
  }
  if (sslMode === "disable" && (!loopback || process.env.NODE_ENV !== "development")) {
    throw new Error("DATABASE_SSL_MODE=disable is only allowed for loopback development databases");
  }
  const configuredMax = Number(process.env.DATABASE_POOL_MAX || 4);
  const poolMax = Number.isFinite(configuredMax)
    ? Math.min(10, Math.max(1, Math.floor(configuredMax)))
    : 4;
  const ca = process.env.DATABASE_CA_CERT;

  return {
    max: Math.min(10, Math.max(1, Math.floor(overrides.max ?? poolMax))),
    idle_timeout: 10,
    max_lifetime: 60 * 5,
    connect_timeout: 10,
    prepare: false,
    ssl: sslMode === "prefer"
      ? "prefer" as const
      : sslMode === "disable" || (!sslMode && allowLocalPlaintext)
        ? false
        : { rejectUnauthorized: true, ...(ca ? { ca } : {}) },
    ...(process.env.DATABASE_READ_ONLY === "true"
      ? { connection: { default_transaction_read_only: true } }
      : {}),
  };
}
