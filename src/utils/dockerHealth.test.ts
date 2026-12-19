import test from "node:test";
import assert from "node:assert/strict";
import {
  hasDockerEndpoint,
  resolveDockerSocketPath,
  shouldAttemptDockerPing,
} from "./dockerHealth";

test("hasDockerEndpoint returns false when docker socket is absent on Linux", () => {
  const exists = () => false;
  assert.equal(hasDockerEndpoint({}, "linux", exists), false);
  assert.equal(hasDockerEndpoint({ DOCKER_SOCKET_PATH: "/var/run/docker.sock" }, "linux", exists), false);
});

test("hasDockerEndpoint returns true when a candidate socket exists or TCP DOCKER_HOST is set", () => {
  const existsRootRun = (p: string) => p === "/run/docker.sock";
  assert.equal(hasDockerEndpoint({}, "linux", existsRootRun), true);
  assert.equal(resolveDockerSocketPath({}, "linux", existsRootRun), "/run/docker.sock");

  assert.equal(
    hasDockerEndpoint({ DOCKER_HOST: "tcp://127.0.0.1:2375" }, "linux", () => false),
    true
  );
  assert.equal(
    hasDockerEndpoint({ ENABLE_DOCKER: "false" }, "linux", () => true),
    false
  );
});

test("shouldAttemptDockerPing skips ping cleanly when socket and daemon are absent", () => {
  assert.deepEqual(
    shouldAttemptDockerPing({
      enableDockerEnv: undefined,
      hasEndpoint: false,
      hasDockerCli: false,
      hasSystemd: false,
    }),
    { ping: false, reason: "no_socket_in_sandbox" }
  );

  assert.deepEqual(
    shouldAttemptDockerPing({
      enableDockerEnv: "false",
      hasEndpoint: true,
      hasDockerCli: true,
      hasSystemd: true,
    }),
    { ping: false, reason: "disabled" }
  );

  assert.deepEqual(
    shouldAttemptDockerPing({
      enableDockerEnv: undefined,
      hasEndpoint: true,
      hasDockerCli: true,
      hasSystemd: true,
    }),
    { ping: true, reason: "ok" }
  );
});
