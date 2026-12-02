import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

// Only the pages that use Supabase Auth. The eve routes (`/eve/v1/*`, `/.well-known/workflow/*`)
// and the public run pages never pass through here.
export const config = {
  matcher: ["/settings", "/settings/:path*", "/login"],
};
