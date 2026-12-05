// dbConfig: prepared statements (one round trip per query instead of two) are on for a direct
// connection, off for Neon's pooled address unless DB_PREPARE=1 says its pooler accepts them.
// Usage: npx tsx tests/db-config.test.mjs
import assert from "node:assert/strict";
import { dbConfig } from "../src/lib/db-config.ts";

const direct = "postgres://u:p@ep-x.us-west-2.aws.neon.tech/db?sslmode=require&channel_binding=require";
const pooled = "postgres://u:p@ep-x-pooler.us-west-2.aws.neon.tech/db?sslmode=require";

delete process.env.DB_PREPARE;
assert.equal(dbConfig(direct).prepare, true);
assert.ok(!dbConfig(direct).url.includes("channel_binding"));
assert.equal(dbConfig(pooled).prepare, false);

process.env.DB_PREPARE = "1";
assert.equal(dbConfig(pooled).prepare, true, "DB_PREPARE=1 turns them on for the pooled address");
process.env.DB_PREPARE = "0";
assert.equal(dbConfig(pooled).prepare, false);
assert.equal(dbConfig(direct).prepare, false, "DB_PREPARE=0 turns them off everywhere");

console.log("db-config: all good");
