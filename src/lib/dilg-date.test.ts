import { describe, expect, it } from "vitest";
import { DILG_MAX_DAYS_AGO, dilgDateRange, isCalendarDate, manilaDate } from "./dilg-date";

describe("the DILG date (slice 2.3.2)", () => {
  it("takes the calendar day in Manila, not UTC", () => {
    // 29 Dec 2026, 17:00 UTC is already 30 December in Manila (UTC+8).
    expect(manilaDate(new Date("2026-12-29T17:00:00Z"))).toBe("2026-12-30");
    expect(manilaDate(new Date("2026-12-29T15:59:00Z"))).toBe("2026-12-29");
  });

  it("accepts today back to 60 days ago, across a year and a leap day", () => {
    expect(DILG_MAX_DAYS_AGO).toBe(60);
    expect(dilgDateRange(new Date("2026-12-29T02:00:00Z"))).toEqual({ min: "2026-10-30", max: "2026-12-29" });
    expect(dilgDateRange(new Date("2027-01-15T02:00:00Z"))).toEqual({ min: "2026-11-16", max: "2027-01-15" });
    expect(dilgDateRange(new Date("2028-04-01T02:00:00Z"))).toEqual({ min: "2028-02-01", max: "2028-04-01" });
  });

  it("knows a real date written as a date field sends it", () => {
    expect(isCalendarDate("2026-12-29")).toBe(true);
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate("2027-02-29")).toBe(false);
    expect(isCalendarDate("2026-13-01")).toBe(false);
    expect(isCalendarDate("29/12/2026")).toBe(false);
    expect(isCalendarDate("2026-12-29T00:00")).toBe(false);
    expect(isCalendarDate("")).toBe(false);
  });
});
