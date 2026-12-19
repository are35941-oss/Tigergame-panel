import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPinggySshArgs,
  getPinggyCommandPreview,
  normalizePinggyTier,
  parsePinggyOutput,
  resolvePinggyHost,
  sanitizePinggyToken,
  validatePinggyPort,
} from "./pinggy";

test("buildPinggySshArgs creates free tunnel with no token required", () => {
  const freeAuto = buildPinggySshArgs({ localPort: 25565, protocol: "tcp", region: "a", tier: "free" });
  assert.equal(freeAuto[freeAuto.length - 1], "tcp@free.pinggy.io");

  // Even if token is passed, explicit free tier stays tokenless
  const freeForced = buildPinggySshArgs({
    localPort: 25565,
    protocol: "tcp",
    region: "a",
    tier: "free",
    token: "shouldBeIgnoredInFreeMode",
  });
  assert.equal(freeForced[freeForced.length - 1], "tcp@free.pinggy.io");

  const args = buildPinggySshArgs({ localPort: 25565, protocol: "tcp", region: "us" });
  assert.ok(args.includes("-p"));
  assert.ok(args.includes("443"));
  assert.ok(args.includes("-R0:127.0.0.1:25565"));
  assert.equal(args[args.length - 1], "tcp@us.pinggy.io");
});

test("buildPinggySshArgs supports pro tier with optional token", () => {
  // Pro tier without a token (optional token)
  const proNoToken = buildPinggySshArgs({
    localPort: 25565,
    protocol: "tcp",
    region: "a",
    tier: "pro",
  });
  assert.equal(proNoToken[proNoToken.length - 1], "tcp@pro.pinggy.io");

  // Pro tier with token
  const proWithToken = buildPinggySshArgs({
    localPort: 25565,
    protocol: "tcp",
    region: "a",
    tier: "pro",
    token: "proTok123",
  });
  assert.equal(proWithToken[proWithToken.length - 1], "proTok123+tcp@pro.pinggy.io");

  const tcpArgs = buildPinggySshArgs({
    localPort: 25566,
    protocol: "tcp",
    region: "ap",
    token: "abc123_Token+xyz",
  });
  assert.equal(tcpArgs[tcpArgs.length - 1], "abc123_Token+xyz+tcp@ap.pinggy.io");

  const httpArgs = buildPinggySshArgs({
    localPort: 8100,
    protocol: "http",
    region: "eu",
    token: "myToken99",
  });
  assert.equal(httpArgs[httpArgs.length - 1], "myToken99@eu.pinggy.io");
});

test("normalizePinggyTier, resolvePinggyHost, and getPinggyCommandPreview format modes cleanly", () => {
  assert.equal(normalizePinggyTier(undefined, false), "free");
  assert.equal(normalizePinggyTier(undefined, true), "pro");
  assert.equal(normalizePinggyTier("free", true), "free");
  assert.equal(resolvePinggyHost("a", "free"), "free.pinggy.io");
  assert.equal(resolvePinggyHost("a", "pro"), "pro.pinggy.io");
  assert.equal(resolvePinggyHost("eu", "pro"), "eu.pinggy.io");

  assert.equal(
    getPinggyCommandPreview({ localPort: 25565, protocol: "tcp", region: "a", tier: "free" }),
    "ssh -p 443 -R0:127.0.0.1:25565 tcp@free.pinggy.io"
  );
  assert.equal(
    getPinggyCommandPreview({ localPort: 25565, protocol: "tcp", region: "a", tier: "pro", hasToken: true }),
    "ssh -p 443 -R0:127.0.0.1:25565 <PRO_TOKEN>+tcp@pro.pinggy.io"
  );
  assert.equal(
    getPinggyCommandPreview({ localPort: 25565, protocol: "tcp", region: "a", tier: "pro", hasToken: false }),
    "ssh -p 443 -R0:127.0.0.1:25565 tcp@pro.pinggy.io"
  );
});

test("validatePinggyPort and sanitizePinggyToken reject invalid inputs", () => {
  assert.throws(() => validatePinggyPort(0));
  assert.throws(() => validatePinggyPort(70000));
  assert.throws(() => sanitizePinggyToken("bad;rm -rf /"));
  assert.throws(() => sanitizePinggyToken("-oProxyCommand=evil"));
});

test("parsePinggyOutput strips ANSI codes and extracts Minecraft TCP address", () => {
  const sample =
    "\x1b[32mYour tunnel is ready:\x1b[0m\n" +
    "Dashboard: https://dashboard.pinggy.io\n" +
    "tcp://rnxyz-192-0-2-1.a.free.pinggy.link:41234\n";
  const parsed = parsePinggyOutput(sample);
  assert.equal(parsed.protocol, "tcp");
  assert.equal(parsed.host, "rnxyz-192-0-2-1.a.free.pinggy.link");
  assert.equal(parsed.port, 41234);
  assert.equal(parsed.connectAddress, "rnxyz-192-0-2-1.a.free.pinggy.link:41234");
  assert.equal(parsed.urls.length, 1);
});

test("parsePinggyOutput extracts HTTPS URL when no TCP endpoint present", () => {
  const sample = "Forwarding http://demo.a.free.pinggy.link -> https://demo.a.free.pinggy.link";
  const parsed = parsePinggyOutput(sample);
  assert.equal(parsed.protocol, "http");
  assert.equal(parsed.publicUrl, "https://demo.a.free.pinggy.link");
  assert.equal(parsed.connectAddress, "https://demo.a.free.pinggy.link");
});
