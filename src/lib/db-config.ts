// Connection settings shared by the app and the scripts (no "server-only" so scripts can use it).
// Neon's pooled URL (host contains "-pooler") goes through PgBouncer in transaction mode,
// where prepared statements were off. Neon's pooler now keeps them per connection, which saves a
// round trip on every query: DB_PREPARE=1 turns them on for the pooled URL (DB_PREPARE=0 turns them
// off everywhere), so it can be tried on the live site and undone without a code change.
// `channel_binding` is a libpq option the postgres.js driver doesn't know, so it's removed.
export function dbConfig(raw = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5499/woofers") {
  const url = new URL(raw);
  url.searchParams.delete("channel_binding");
  const flag = process.env.DB_PREPARE;
  const prepare = flag === "1" ? true : flag === "0" ? false : !url.hostname.includes("-pooler");
  return { url: url.toString(), prepare };
}
