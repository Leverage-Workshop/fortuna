import { describe, expect, test } from "vitest";
import { z } from "zod";
import { defineRunTool, getBriefTool, readDocumentTool, writeDocumentTool } from "../agent/lib/run-tools.ts";

describe("defineRunTool", () => {
  const run = async () => ({ output: {}, summary: "" });

  test.each(["cutoff", "asOf", "as_of", "AsOf"])("refuses an input field named %s", (key) => {
    expect(() =>
      defineRunTool("political_constraint", {
        description: "x",
        inputSchema: z.object({ [key]: z.string() }),
        dated: true,
        run,
      }),
    ).toThrow(/cutoff/);
  });

  test("accepts other inputs", () => {
    expect(() =>
      defineRunTool("economic_constraint", { description: "x", inputSchema: z.object({ series: z.string() }), dated: true, run }),
    ).not.toThrow();
  });

  test("the shared tools build for every role and take no run, role or date input", () => {
    for (const make of [readDocumentTool, writeDocumentTool, getBriefTool]) {
      const tool = make("judge");
      const keys = Object.keys((tool.inputSchema as z.ZodObject).shape);
      expect(keys.filter((k) => /run|role|cutoff|as_?of/i.test(k))).toEqual([]);
    }
  });
});
