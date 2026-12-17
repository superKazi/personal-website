import assert from "node:assert/strict";
import { test } from "node:test";
import { freshToggleState, transitionToggle } from "./toggle-state.ts";

void test("starts off and requests optimistic on and off changes in order", () => {
  const initial = freshToggleState();
  assert.deepEqual(initial, { on: false, request: 0, retry: false });

  const on = transitionToggle(initial, { type: "request", on: true });
  assert.deepEqual(on.nextState, { on: true, request: 1, retry: false });
  assert.equal(on.change, true);

  const off = transitionToggle(on.nextState, { type: "request", on: false });
  assert.deepEqual(off.nextState, { on: false, request: 2, retry: false });
  assert.equal(off.change, false);
});

void test("successful activation preserves optimistic feedback without more effects", () => {
  const activation = transitionToggle(freshToggleState(), {
    type: "request",
    on: true,
  });
  const success = transitionToggle(activation.nextState, {
    type: "success",
    request: activation.nextState.request,
  });
  assert.deepEqual(success.nextState, activation.nextState);
  assert.equal(success.change, undefined);
  assert.equal(success.failed, undefined);
});

void test("activation failure rolls back, requests cleanup and supports retry", () => {
  const activation = transitionToggle(freshToggleState(), {
    type: "request",
    on: true,
  });
  const failure = transitionToggle(activation.nextState, {
    type: "failure",
    request: activation.nextState.request,
    on: true,
  });
  assert.deepEqual(failure.nextState, {
    on: false,
    request: 1,
    retry: true,
  });
  assert.equal(failure.change, false);
  assert.equal(failure.failed, "activation");

  const retry = transitionToggle(failure.nextState, {
    type: "request",
    on: true,
  });
  assert.deepEqual(retry.nextState, { on: true, request: 2, retry: false });
  assert.equal(retry.change, true);
  assert.equal(retry.failed, undefined);
});

void test("rapid on/off/on ignores late results from superseded requests", () => {
  const first = transitionToggle(freshToggleState(), {
    type: "request",
    on: true,
  });
  const second = transitionToggle(first.nextState, {
    type: "request",
    on: false,
  });
  const latest = transitionToggle(second.nextState, {
    type: "request",
    on: true,
  });
  assert.deepEqual(
    [first.change, second.change, latest.change],
    [true, false, true],
  );
  assert.deepEqual(latest.nextState, { on: true, request: 3, retry: false });

  for (const event of [
    { type: "failure", request: 1, on: true },
    { type: "failure", request: 2, on: false },
  ] as const) {
    const stale = transitionToggle(latest.nextState, event);
    assert.deepEqual(stale.nextState, latest.nextState);
    assert.equal(stale.change, undefined);
    assert.equal(stale.failed, undefined);
  }
});

void test("shutdown failure stays off without retry feedback or another change", () => {
  const on = transitionToggle(freshToggleState(), {
    type: "request",
    on: true,
  });
  const off = transitionToggle(on.nextState, { type: "request", on: false });
  const failure = transitionToggle(off.nextState, {
    type: "failure",
    request: off.nextState.request,
    on: false,
  });
  assert.deepEqual(failure.nextState, {
    on: false,
    request: 2,
    retry: false,
  });
  assert.equal(failure.change, undefined);
  assert.equal(failure.failed, "shutdown");
});

void test("retry status expires as a plain transition", () => {
  const on = transitionToggle(freshToggleState(), {
    type: "request",
    on: true,
  });
  const failure = transitionToggle(on.nextState, {
    type: "failure",
    request: on.nextState.request,
    on: true,
  });
  const expired = transitionToggle(failure.nextState, { type: "clear-retry" });
  assert.deepEqual(expired.nextState, {
    on: false,
    request: 1,
    retry: false,
  });
  assert.equal(expired.change, undefined);
  assert.equal(expired.failed, undefined);
});

void test("forced off immediately supersedes pending activation", () => {
  const activation = transitionToggle(freshToggleState(), {
    type: "request",
    on: true,
  });
  const forcedOff = transitionToggle(activation.nextState, {
    type: "request",
    on: false,
  });
  assert.deepEqual(forcedOff.nextState, {
    on: false,
    request: 2,
    retry: false,
  });
  assert.equal(forcedOff.change, false);

  const late = transitionToggle(forcedOff.nextState, {
    type: "failure",
    request: activation.nextState.request,
    on: true,
  });
  assert.deepEqual(late.nextState, forcedOff.nextState);
  assert.equal(late.failed, undefined);
});
