#!/usr/bin/env node
/**
 * Stand-in for Supabase's transaction pooler (Supavisor before 2.10) in front of the test
 * database, with the habit that once took the live shop down: a connection that is sent a
 * second query before the first is answered never answers again.
 *
 * The site must never trigger that. e2e/run.mjs reads the count from http://localhost:6544.
 */
import { createServer } from "node:http";
import net from "node:net";

const db = new URL(process.env.DATABASE_URL);
let stuck = 0, opened = 0;

net.createServer((client) => {
  opened++;
  const server = net.connect(+(db.port || 5432), db.hostname);
  let up = Buffer.alloc(0), down = Buffer.alloc(0), started = false, unanswered = 0, dead = false;
  client.on("data", (d) => {
    if (dead) return;
    up = Buffer.concat([up, d]);
    const pass = [];
    for (;;) {
      const head = started ? 1 : 0; // the first message has no type byte
      if (up.length < head + 4) break;
      const size = up.readInt32BE(head) + head;
      if (up.length < size) break;
      if (!started) { started = true; unanswered = 1; }
      else if (up[0] === 0x51 || up[0] === 0x53) { // Query, or the Sync that ends an extended query
        if (unanswered) { dead = true; stuck++; console.log("stuck: a query was sent before the last one was answered"); return; }
        unanswered++;
      }
      pass.push(up.subarray(0, size));
      up = up.subarray(size);
    }
    if (pass.length) server.write(Buffer.concat(pass));
  });
  server.on("data", (d) => {
    if (dead) return;
    down = Buffer.concat([down, d]);
    let at = 0;
    while (down.length - at >= 5) {
      const size = down.readInt32BE(at + 1) + 1;
      if (down.length - at < size) break;
      if (down[at] === 0x5a) unanswered--; // ReadyForQuery
      at += size;
    }
    down = down.subarray(at);
    client.write(d);
  });
  client.on("close", () => server.destroy());
  server.on("close", () => { if (!dead) client.destroy(); });
  client.on("error", () => {});
  server.on("error", () => {});
}).listen(6543, "127.0.0.1");

createServer((_, res) => res.end(JSON.stringify({ stuck, opened }))).listen(6544, "127.0.0.1");
