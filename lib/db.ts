import "server-only";
import postgres from "postgres";
import { getDatabaseOptions } from "@/lib/db-config";

type Sql = postgres.Sql;
const globalForPg = globalThis as typeof globalThis & { __pgSql?: Sql };
let localSql: Sql | undefined;

function getSql(): Sql {
  if (globalForPg.__pgSql) return globalForPg.__pgSql;
  if (localSql) return localSql;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required for database access");
  const client = postgres(connectionString, {
    ...getDatabaseOptions(connectionString),
    transform: postgres.toCamel,
  });
  if (process.env.NODE_ENV !== "production") globalForPg.__pgSql = client;
  localSql = client;
  return client;
}

// Keep the existing tagged-template API while delaying connection creation
// until a request or query actually needs the database.
const sql = new Proxy((() => undefined) as unknown as Sql, {
  apply(_target, thisArg, args) {
    const client = getSql();
    return Reflect.apply(client, thisArg, args);
  },
  get(_target, key) {
    const client = getSql();
    const value = Reflect.get(client, key, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export default sql;
