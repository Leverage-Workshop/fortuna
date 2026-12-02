import { describe, expect, it } from "vitest";
import { supabaseAuthConfig } from "./config";

describe("supabaseAuthConfig", () => {
  it("needs both the URL and the publishable key", () => {
    expect(supabaseAuthConfig({})).toBeNull();
    expect(supabaseAuthConfig({ SUPABASE_URL: "https://x.supabase.co" })).toBeNull();
    expect(supabaseAuthConfig({ SUPABASE_URL: " ", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" })).toBeNull();
  });

  it("trims the values", () => {
    expect(supabaseAuthConfig({ SUPABASE_URL: " https://x.supabase.co ", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x\n" })).toEqual({
      url: "https://x.supabase.co",
      publishableKey: "sb_publishable_x",
    });
  });
});
