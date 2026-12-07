// Creates the vendor intake tables and loads the demo vendor master. Leaves every other table alone.
// Usage: npm run db:intake   (reads DATABASE_URL from .env.local)
import "../evals/env";
import fs from "node:fs";
import pg from "pg";
import { vendorMaster } from "../src/lib/intake/agent";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set in .env.local");

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  await client.query("begin");
  await client.query(fs.readFileSync("supabase/intake-schema.sql", "utf8"));
  for (const v of vendorMaster()) {
    await client.query(
      `insert into intake_vendors (id, fraud_watch, callback_phone, record, seed) values ($1,$2,$3,$4,$4)
       on conflict (id) do update set fraud_watch = excluded.fraud_watch, callback_phone = excluded.callback_phone, seed = excluded.seed`,
      [v.id, v.fraudWatch, v.callbackPhone, JSON.stringify(v.record)],
    );
  }
  await client.query("commit");
  console.log(`Intake tables ready, ${vendorMaster().length} vendors loaded.`);
} catch (e) {
  await client.query("rollback");
  throw e;
} finally {
  await client.end();
}
