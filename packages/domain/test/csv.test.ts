import { describe, expect, it } from "vitest";
import { csvCell, parseCsv, toCsv } from "../src/csv";

describe("csv", () => {
  it("parses quotes, escaped quotes, newlines in cells, CRLF and BOM", () => {
    const rows = parseCsv('﻿Name,Notes\r\n"Acme, Inc.","said ""hi""\nthere"\r\nBeta,\r\n');
    expect(rows).toEqual([["Name", "Notes"], ["Acme, Inc.", 'said "hi"\nthere'], ["Beta", ""]]);
  });
  it("detects semicolon-separated files (German Excel)", () => {
    expect(parseCsv("Name;Country\nMüller GmbH;DE\n")).toEqual([["Name", "Country"], ["Müller GmbH", "DE"]]);
  });
  it("neutralises formulas on export", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+49 30 1234")).toBe("'+49 30 1234");
    expect(toCsv(["a"], [["x"]])).toBe("﻿a\r\nx\r\n");
  });
  it("round-trips its own output", () => {
    const csv = toCsv(["Name", "Notes"], [["A, B", 'q"uote'], ["Line\nbreak", ""]]);
    expect(parseCsv(csv)).toEqual([["Name", "Notes"], ["A, B", 'q"uote'], ["Line\nbreak", ""]]);
  });
});
