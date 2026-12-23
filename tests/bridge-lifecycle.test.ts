import assert from "node:assert/strict";
import { test } from "node:test";
import { Bridge } from "../src/bridge.ts";

test("bad polls do not connect; a valid command completes and shutdown releases the next poll", async (t) => {
  const bridge = new Bridge(0, "local-test");
  await bridge.start();
  t.after(() => bridge.stop());
  assert.equal(bridge.portConflict, null);
  const url = new URL("bridge?token=local-test", bridge.previewUrl());
  const poll = (body: string) => fetch(url, { method: "POST", body, signal: AbortSignal.timeout(5000) });
  for (const body of ["{", "null", "[]", '{"results":[null]}', '{"hello":false}']) {
    const response = await poll(body);
    assert.equal(response.status, 400);
    await response.text();
    assert.equal(bridge.isConnected, false);
    assert.equal(bridge.everConnected, false);
  }
  const events: boolean[] = [];
  bridge.onConnectionChange((connected) => events.push(connected));
  const reply = bridge.call("ping");
  const response = await poll(JSON.stringify({ hello: { app: "LibreSprite" }, results: [] }));
  const { cmds } = await response.json() as { cmds: Array<{ id: string; method: string }> };
  assert.equal(cmds.length, 1);
  assert.equal(cmds[0].method, "ping");
  const next = poll(JSON.stringify({ results: [{ id: cmds[0].id, ok: true, result: { hasSprite: true } }] }));
  assert.deepEqual(await reply, { hasSprite: true });
  bridge.stop();
  assert.equal(bridge.isConnected, false);
  assert.deepEqual(events, [true, false]);
  assert.deepEqual(await (await next).json(), { cmds: [] });
});
