import { localDev, vercelOidc } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";

// Who may call the agent's HTTP routes. Fortuna has one owner and no user accounts (PRD
// non-goals), so only this Vercel project's own OIDC tokens (its server code) and the local dev
// server are accepted. Everything else, including anonymous traffic on the public custom
// domain, gets a 401: a run spends money, so the route must never be open.
export default eveChannel({
  auth: [vercelOidc(), localDev()],
});
