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
    const environment = process.env.NEXT_PUBLIC_DEPLOYMENT_ENV;
    const canLifecycle = (environment === "staging" || environment === "production")
      && env.SECURITY_ENVIRONMENT === environment && Boolean(principal)
      && (isPrimary || decision.viewLifecycle === true)
      && (decision.platformAccess === "wallet" || decision.platformAccess === "both");
    const url = new URL(request.url);
    const segments = url.pathname === "/api/wallet-segments";
    if (segments || url.pathname === "/api/wallet-lifecycle") {
      if (segments && !decision.canExport) return privateResponse(new Response("Forbidden", {status:403}));
      if (!canLifecycle || request.method !== "GET") return privateResponse(new Response("Forbidden", {status:403}));
      try {
        const snapshot = await env.DASHBOARD_SNAPSHOTS.get<{environment:string;platform:string;version:number;segments?:{batch:string;counts:number[]}}>(
          `crm:wallet:${environment}:v1`, {type:"json"});
        if (snapshot?.environment === environment && snapshot.platform === "wallet" && snapshot.version === 1) {
          if (!segments) return privateResponse(Response.json(snapshot));
          const index = url.searchParams.get("group") ?? "";
          if (!/^[0-4]$/.test(index)) return privateResponse(new Response("Invalid group",{status:400}));
          const meta = snapshot.segments;
          if (!meta || meta.batch !== url.searchParams.get("batch"))
            return privateResponse(new Response("Reload",{status:409}));
          const lists = await env.DASHBOARD_SNAPSHOTS.get<{environment:string;platform:string;version:number;batch:string;demo:boolean;groups:unknown[][]}>(
            `crm:wallet:${environment}:segments:v1`,{type:"json"});
          const rows = lists?.groups?.[Number(index)];
          if (lists?.environment===environment && lists.platform==="wallet" && lists.version===1 &&
              lists.demo===true && lists.batch===meta.batch && Array.isArray(rows) && rows.length===meta.counts[Number(index)] &&
              rows.every(row=>Array.isArray(row) && /^DEMO-[a-f0-9]{12}$/.test(row[0])))
            return privateResponse(Response.json({rows,batch:lists.batch}));
        }
      } catch { /* No fallback to another environment. */ }
      return privateResponse(new Response("Unavailable", {status:503}));
    }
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
    const permissions = {
      canExport: decision.canExport === true,
      canManageAccounts: decision.canManageAccounts === true,
      canApiClients, canLifecycle, canImportApiClients,
      platformAccess: decision.platformAccess,
    };
    if (url.pathname === "/api/permissions") return privateResponse(Response.json(permissions));
    if (principal && request.method === "GET" && url.pathname === "/" &&
        request.headers.get("Accept")?.includes("text/html") && !request.headers.has("RSC")) {
      const page = privateResponse(await handler.fetch(request, env, ctx));
      if (!page.ok || !page.headers.get("Content-Type")?.includes("text/html")) return page;
      const platform = permissions.platformAccess === "wallet" ? "wallet" : "business";
      // The API independently verifies this session and applies the account scope.
      page.headers.append("Link", `</api/dashboard?platform=${platform}&cacheOnly=1>; rel=preload; as=fetch; crossorigin=anonymous`);
      return new HTMLRewriter().on("html", {
        element(el) { el.setAttribute("data-dashboard-access", JSON.stringify(permissions)); }
      }).transform(page);
    }
    if (principal && request.method === "GET" &&
        /^\/_next\/static\/(chunks|css)\/[\w.-]+[.-][\w-]{8,}\.(js|css)$/.test(url.pathname)) {
      const asset = privateResponse(await env.ASSETS.fetch(request));
      if (asset.status === 200 && /javascript|text\/css/.test(asset.headers.get("Content-Type") || "") && !asset.headers.has("Set-Cookie")) {
        asset.headers.set("Cache-Control","private, max-age=31536000, immutable");
      }
      if (asset.status !== 404) return asset;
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
