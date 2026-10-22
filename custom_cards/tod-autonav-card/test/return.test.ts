import { describe, it, expect, vi, afterEach } from "vitest";
import { ReturnTimer, returnPath, parseReturnAfter, type HassLike } from "../src/tod-autonav-card";

function hass(period: string): HassLike {
  return { states: { "sensor.kitchen_time_of_day": { state: period } } };
}

describe("returnPath", () => {
  it("goes to the view for the current period", () => {
    expect(returnPath(hass("afternoon"), "/kitchen-snapshot")).toBe("/kitchen-snapshot/afternoon");
  });

  it("falls back to the dashboard root when the sensor is unusable", () => {
    // The root lands on the first time view; never strand the panel on Lists.
    expect(returnPath(hass("unavailable"), "/kitchen-snapshot")).toBe("/kitchen-snapshot");
    expect(returnPath(undefined, "/kitchen-snapshot")).toBe("/kitchen-snapshot");
  });
});

describe("parseReturnAfter", () => {
  it("defaults to 120 seconds", () => {
    expect(parseReturnAfter(undefined)).toBe(120);
  });

  it("accepts a positive number of seconds", () => {
    expect(parseReturnAfter(45)).toBe(45);
  });

  it("rejects zero, negatives and non-numbers", () => {
    expect(() => parseReturnAfter(0)).toThrow();
    expect(() => parseReturnAfter(-5)).toThrow();
    expect(() => parseReturnAfter("2m")).toThrow();
  });
});

describe("ReturnTimer", () => {
  afterEach(() => vi.useRealTimers());

  it("fires once the idle period elapses", () => {
    vi.useFakeTimers();
    const fire = vi.fn();
    const t = new ReturnTimer(120_000, fire);
    t.poke();
    vi.advanceTimersByTime(119_999);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it("restarts the countdown on every poke", () => {
    vi.useFakeTimers();
    const fire = vi.fn();
    const t = new ReturnTimer(120_000, fire);
    t.poke();
    vi.advanceTimersByTime(100_000);
    t.poke();
    vi.advanceTimersByTime(100_000);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20_000);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it("never fires after stop", () => {
    vi.useFakeTimers();
    const fire = vi.fn();
    const t = new ReturnTimer(120_000, fire);
    t.poke();
    t.stop();
    vi.advanceTimersByTime(500_000);
    expect(fire).not.toHaveBeenCalled();
  });
});
