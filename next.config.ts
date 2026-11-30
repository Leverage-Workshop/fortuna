import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {};

// Next.js hosts the eve agent in `agent/`: `next build` also builds it, `next dev` starts it, and
// on Vercel it deploys as its own service behind `/eve/v1/*` (eve "Next.js" guide).
export default withEve(nextConfig);
