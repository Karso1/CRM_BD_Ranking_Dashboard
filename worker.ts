import { clientResponse } from "./lib/api-clients";
import handler from "vinext/server/fetch-handler";
import { privateResponse } from "./lib/site-access";
import { stagingBdDashboard } from "./lib/bd-scope";
import { securityAccess } from "./lib/security-http";
export { UPaySecurityAccount as UPaySecurityAccountV2, UPayAccountDirectory as UPayAccountDirectoryV2 } from "./lib/security-objects";

export default {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
    const decision = await securityAccess(request, env);
    if (decision?.response) return decision.response;
    const principal = decision.principal;
    const isPrimary = principal?.role === "admin" && principal.primary;
    const canImportApiClients = isPrimary && env.DASHBOARD_USERNAME?.toLowerCase() === "upay";
    const canApiClients = Boolean(principal) && (canImportApiClients || (!isPrimary && decision?.viewApiClients === true));
    if (new URL(request.url).pathname === "/api/api-clients") {
      if (!canApiClients || (!canImportApiClients && !["GET","HEAD"].includes(request.method))) {
        return privateResponse(new Response("Forbidden", {status:403}));
      }
      const scope = principal?.role === "bd" ? {owner:principal.owner}
        : isPrimary || decision?.includeInHouse === true ? undefined : {bdOnly:true as const};
      return privateResponse(await clientResponse(request, env.DASHBOARD_SNAPSHOTS, scope));
    }
    if (new URL(request.url).pathname === "/api/permissions") {
      return privateResponse(Response.json({
        canExport: decision?.canExport === true,
        canManageAccounts: decision?.canManageAccounts === true,
        canApiClients,
        canImportApiClients,
        platformAccess: decision.platformAccess,
      }));
    }
    const teamLead = principal?.role === "admin" && !principal.primary;
    if (principal?.role === "bd" || teamLead) {
      const url = new URL(request.url);
      if (url.pathname === "/api/dashboard") {
        if (!["GET", "HEAD"].includes(request.method) || url.searchParams.get("refresh") === "1") {
          return privateResponse(Response.json({ error: "Forbidden." }, { status: 403 }));
        }
        const platform = url.searchParams.get("platform");
        if (platform !== "business" && platform !== "wallet") return privateResponse(Response.json({ error: "Invalid platform." }, { status: 400 }));
        if (teamLead && decision?.includeInHouse === true) return privateResponse(await handler.fetch(request, env, ctx));
        try {
          const published: unknown = await env.DASHBOARD_SNAPSHOTS.get(`dashboard:${platform}:latest`, { type: "json" });
          const scoped = stagingBdDashboard(published, platform, principal?.role === "bd" ? principal.owner : undefined);
          if (!scoped || scoped.environment !== process.env.NEXT_PUBLIC_DEPLOYMENT_ENV) return privateResponse(Response.json({ error: "Data unavailable." }, { status: 503 }));
          return privateResponse(Response.json(scoped));
        } catch { return privateResponse(Response.json({ error: "Data unavailable." }, { status: 503 })); }
      }
      if (url.pathname === "/" || url.pathname === "/upay-logo.png" || url.pathname.startsWith("/_next/") || url.pathname === "/vinext-client-entry-manifest.json") {
        if (url.pathname !== "/") {
          const asset = await env.ASSETS.fetch(request);
          if (asset.status !== 404) return privateResponse(asset);
        }
        return privateResponse(await handler.fetch(request, env, ctx));
      }
      return privateResponse(Response.json({ error: "Forbidden." }, { status: 403 }));
    }
    // Vite assets (including bundled fallback data) must pass the same gate.
    if (request.method === "GET" || request.method === "HEAD") {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return privateResponse(asset);
    }
    return privateResponse(await handler.fetch(request, env, ctx));
  },
};
