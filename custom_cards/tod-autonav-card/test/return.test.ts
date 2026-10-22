import { describe, it, expect, vi, afterEach } from "vitest";
import {
  ReturnTimer,
  returnPath,
  isHomePath,
  shouldReturnHome,
  type HassLike,
} from "../src/tod-autonav-card";

function hass(period: string): HassLike {
  return { states: { "sensor.kitchen_time_of_day": { state: period } } };
}

describe("returnPath", () => {
  it("goes to the view for the current period", () => {
    expect(returnPath(hass("afternoon"), "/kitchen-snapshot")).toBe("/kitchen-snapshot/afternoon");
  });

  it("falls back to the dashboard root when the sensor is unusable", () => {
    // The root lands on the first time view; never strand the panel elsewhere.
    expect(returnPath(hass("unavailable"), "/kitchen-snapshot")).toBe("/kitchen-snapshot");
    expect(returnPath(undefined, "/kitchen-snapshot")).toBe("/kitchen-snapshot");
  });
});

describe("isHomePath", () => {
  it("counts the three time views and the dashboard root as home", () => {
    for (const p of [
      "/kitchen-snapshot",
      "/kitchen-snapshot/",
      "/kitchen-snapshot/morning",
      "/kitchen-snapshot/afternoon",
      "/kitchen-snapshot/evening",
    ]) {
      expect(isHomePath(p), p).toBe(true);
    }
  });

  it("treats every other page as away", () => {
    for (const p of [
      "/kitchen-snapshot/schedule",
      "/kitchen-snapshot/lists",
      "/cod-chores",
      "/cod-chores/0",
      "/map",
      "/config/dashboard",
      "/kitchen-snapshot-other/morning",
    ]) {
      expect(isHomePath(p), p).toBe(false);
    }
  });
});

describe("shouldReturnHome", () => {
  it("returns the panel user from an away page", () => {
    expect(shouldReturnHome("Panel", "/cod-chores")).toBe(true);
  });

  it("leaves the panel user alone at home", () => {
    expect(shouldReturnHome("Panel", "/kitchen-snapshot/evening")).toBe(false);
  });

  it("never moves any other user — phones and laptops browse freely", () => {
    expect(shouldReturnHome("KitchenCom", "/cod-chores")).toBe(false);
  });

  it("does nothing while the user is not known yet", () => {
    expect(shouldReturnHome(undefined, "/cod-chores")).toBe(false);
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
