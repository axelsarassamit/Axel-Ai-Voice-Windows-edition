import { shell } from "electron";
import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  clearGoogleTokens,
  getGoogleDesktopOAuthConfig,
  getGoogleTokens,
  saveGoogleTokens,
  type StoredGoogleTokens,
} from "./vault";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
const PREFERRED_LOOPBACK_PORT = 48291;

export const DEFAULT_STUDIO_BRIDGE_URL =
  process.env.AXEL_STUDIO_URL ||
  "https://ais-pre-pxziengrlfrae45w5s4fte-863259943949.asia-northeast1.run.app";

function base64Url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(crypto.randomBytes(32));
  const challenge = base64Url(
    crypto.createHash("sha256").update(verifier).digest()
  );
  return { verifier, challenge };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderCallbackPage(title: string, detail: string, ok: boolean): string {
  const accent = ok ? "#3DDC97" : "#FF6B7A";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Axel AI Writer — Google Sign-In</title>
  <style>
    body { margin:0; font-family: "Segoe UI", system-ui, sans-serif; background:#070B12; color:#F5F8FC; display:flex; align-items:center; justify-content:center; min-height:100vh; }
    .card { max-width:440px; padding:28px; border-radius:16px; background:#0F1726; border:1px solid #22334D; text-align:center; }
    h1 { margin:0 0 8px; font-size:20px; color:${accent}; }
    p { margin:0; font-size:14px; color:#A5B8D0; line-height:1.5; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(detail)}</p>
  </div>
</body>
</html>`;
}

function listenLoopback(
  server: http.Server,
  preferredPort: number
): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      if (err.code === "EADDRINUSE" && preferredPort !== 0) {
        server.removeListener("error", onError);
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address() as AddressInfo;
          resolve(addr.port);
        });
      } else {
        reject(err);
      }
    };
    server.once("error", onError);
    server.listen(preferredPort, "127.0.0.1", () => {
      server.removeListener("error", onError);
      const addr = server.address() as AddressInfo;
      resolve(addr.port);
    });
  });
}

/**
 * Performs Google OAuth 2.0 Desktop Loopback flow (127.0.0.1 + PKCE S256 + CSRF state).
 * Requires a Google Cloud "Desktop app" OAuth Client ID (and its Client Secret, which Google
 * requires on Desktop token exchange alongside PKCE).
 */
export async function signInGoogleLoopback(options: {
  clientId: string;
  clientSecret?: string;
  includeGmail?: boolean;
}): Promise<StoredGoogleTokens> {
  const clientId = options.clientId.replace(/[\s"']+/g, "");
  const clientSecret =
    (options.clientSecret || "").replace(/[\s"']+/g, "") || undefined;
  if (!clientId) {
    throw new Error(
      "No Google Desktop OAuth Client ID is configured yet. Create a 'Desktop app' OAuth Client ID in Google Cloud Console or use Quick Connect via Web Studio."
    );
  }

  const scopes = [
    "openid",
    "email",
    "https://www.googleapis.com/auth/drive.file",
  ];
  if (options.includeGmail !== false) {
    scopes.push("https://www.googleapis.com/auth/gmail.readonly");
  }

  const { verifier, challenge } = createPkcePair();
  const expectedState = base64Url(crypto.randomBytes(24));

  return new Promise<StoredGoogleTokens>((resolve, reject) => {
    let settled = false;
    let activePort = 0;

    const server = http.createServer(async (req, res) => {
      if (settled) {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end("Completed");
        return;
      }

      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      if (reqUrl.pathname !== "/oauth/callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const returnedState = reqUrl.searchParams.get("state") || "";
      const code = reqUrl.searchParams.get("code") || "";
      const oauthError = reqUrl.searchParams.get("error") || "";

      const finish = (err?: Error, tokens?: StoredGoogleTokens) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutHandle);
        server.close();
        if (err) reject(err);
        else if (tokens) resolve(tokens);
      };

      if (oauthError) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          renderCallbackPage(
            "Sign-in cancelled",
            "You can close this tab and return to Axel AI Writer.",
            false
          )
        );
        finish(new Error(`Google sign-in declined: ${oauthError}`));
        return;
      }

      if (!code || returnedState !== expectedState) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          renderCallbackPage(
            "Security check failed",
            "State mismatch during sign-in. Please close this tab and try again from Axel AI Writer.",
            false
          )
        );
        finish(new Error("OAuth CSRF state validation failed."));
        return;
      }

      try {
        const redirectUri = `http://127.0.0.1:${activePort}/oauth/callback`;
        const params = new URLSearchParams({
          client_id: clientId,
          code,
          code_verifier: verifier,
          grant_type: "authorization_code",
          redirect_uri: redirectUri,
        });
        if (clientSecret) {
          params.set("client_secret", clientSecret);
        }

        const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: params.toString(),
        });

        const tokenJson = (await tokenRes.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
          error?: string;
        };

        if (!tokenRes.ok || !tokenJson.access_token) {
          const detail =
            tokenJson.error_description ||
            tokenJson.error ||
            "Failed to exchange Google OAuth code.";
          throw new Error(
            detail.includes("client_secret")
              ? `${detail} — Paste the Client Secret from your Google Desktop OAuth Client in the setup panel.`
              : detail
          );
        }

        let email = "Connected Google account";
        try {
          const userRes = await fetch(GOOGLE_USERINFO_URL, {
            headers: { Authorization: `Bearer ${tokenJson.access_token}` },
          });
          if (userRes.ok) {
            const profile = (await userRes.json()) as { email?: string };
            if (profile.email) email = profile.email;
          }
        } catch {
          // Non-fatal
        }

        const stored: StoredGoogleTokens = {
          accessToken: tokenJson.access_token,
          refreshToken: tokenJson.refresh_token,
          expiresAt: Date.now() + (tokenJson.expires_in || 3500) * 1000,
          email,
          clientId,
          clientSecret,
        };
        saveGoogleTokens(stored);

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          renderCallbackPage(
            "Connected to Axel AI Writer",
            "Google Drive & Gmail sync is ready. You can close this browser tab now.",
            true
          )
        );
        finish(undefined, stored);
      } catch (err) {
        res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          renderCallbackPage(
            "Connection error",
            err instanceof Error ? err.message : "Could not complete sign-in.",
            false
          )
        );
        finish(err instanceof Error ? err : new Error(String(err)));
      }
    });

    const timeoutHandle = setTimeout(() => {
      if (settled) return;
      settled = true;
      server.close();
      reject(new Error("Google sign-in timed out after 3 minutes."));
    }, 180_000);

    void listenLoopback(server, PREFERRED_LOOPBACK_PORT)
      .then((port) => {
        activePort = port;
        const redirectUri = `http://127.0.0.1:${port}/oauth/callback`;
        const authUrl = new URL(GOOGLE_AUTH_URL);
        authUrl.searchParams.set("client_id", clientId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("scope", scopes.join(" "));
        authUrl.searchParams.set("code_challenge", challenge);
        authUrl.searchParams.set("code_challenge_method", "S256");
        authUrl.searchParams.set("state", expectedState);
        authUrl.searchParams.set("access_type", "offline");
        authUrl.searchParams.set("prompt", "consent");

        void shell.openExternal(authUrl.toString());
      })
      .catch((err) => {
        clearTimeout(timeoutHandle);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
  });
}

/**
 * Zero-config fallback: opens the user's hosted Axel AI Writer Web Studio in their system browser,
 * lets them sign in with the already-authorized Firebase Google OAuth popup, and receives the
 * access token securely via a single-use localhost POST with CSRF state verification.
 */
export async function signInViaWebStudioBridge(options?: {
  studioUrl?: string;
}): Promise<StoredGoogleTokens> {
  const rawStudioUrl = (options?.studioUrl || DEFAULT_STUDIO_BRIDGE_URL).trim();
  const parsedStudio = new URL(rawStudioUrl);
  if (
    parsedStudio.protocol !== "https:" &&
    parsedStudio.hostname !== "localhost" &&
    parsedStudio.hostname !== "127.0.0.1"
  ) {
    throw new Error("Studio URL must use https://.");
  }

  const allowedOrigin = parsedStudio.origin;
  const expectedState = base64Url(crypto.randomBytes(24));

  return new Promise<StoredGoogleTokens>((resolve, reject) => {
    let settled = false;

    const finish = (err?: Error, tokens?: StoredGoogleTokens) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      server.close();
      if (err) reject(err);
      else if (tokens) resolve(tokens);
    };

    const server = http.createServer((req, res) => {
      const origin = req.headers.origin || "";
      const isAllowedOrigin = origin === allowedOrigin;

      if (isAllowedOrigin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        res.setHeader("Access-Control-Allow-Private-Network", "true");
      }

      if (req.method === "OPTIONS") {
        res.writeHead(isAllowedOrigin ? 204 : 403);
        res.end();
        return;
      }

      const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
      if (req.method !== "POST" || reqUrl.pathname !== "/bridge-token") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      if (!isAllowedOrigin) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Untrusted origin." }));
        return;
      }

      let rawBody = "";
      req.on("data", (chunk) => {
        rawBody += String(chunk);
        if (rawBody.length > 64_000) {
          req.destroy();
        }
      });

      req.on("end", () => {
        try {
          const payload = JSON.parse(rawBody) as {
            state?: string;
            accessToken?: string;
            email?: string;
          };
          if (!payload.state || payload.state !== expectedState) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: "Invalid bridge state." }));
            return;
          }
          if (!payload.accessToken || payload.accessToken.length < 20) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: "Missing access token." }));
            return;
          }

          const stored: StoredGoogleTokens = {
            accessToken: payload.accessToken,
            expiresAt: Date.now() + 3300 * 1000,
            email: (payload.email || "Connected Google account").trim(),
            clientId: "web-studio-bridge",
          };
          saveGoogleTokens(stored);

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          finish(undefined, stored);
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "Invalid payload." }));
        }
      });
    });

    const timeoutHandle = setTimeout(() => {
      finish(new Error("Web Studio sign-in timed out after 3 minutes."));
    }, 180_000);

    void listenLoopback(server, 0)
      .then((port) => {
        const launchUrl = new URL(parsedStudio.toString());
        launchUrl.searchParams.set("desktopBridgePort", String(port));
        launchUrl.searchParams.set("bridgeState", expectedState);
        void shell.openExternal(launchUrl.toString());
      })
      .catch((err) => {
        finish(err instanceof Error ? err : new Error(String(err)));
      });
  });
}

/**
 * Returns a valid Google OAuth access token from DPAPI vault, automatically refreshing if expired.
 */
export async function getValidGoogleAccessToken(): Promise<{
  accessToken: string | null;
  email: string | null;
  error?: string;
}> {
  const stored = getGoogleTokens();
  if (!stored) {
    return { accessToken: null, email: null };
  }

  // Still valid with 2-minute buffer
  if (stored.accessToken && stored.expiresAt > Date.now() + 120_000) {
    return { accessToken: stored.accessToken, email: stored.email };
  }

  if (!stored.refreshToken || stored.clientId === "web-studio-bridge") {
    clearGoogleTokens();
    return {
      accessToken: null,
      email: null,
      error: "Google session expired. Please reconnect your account.",
    };
  }

  const savedCfg = getGoogleDesktopOAuthConfig();
  const envClientId = (process.env.GOOGLE_DESKTOP_CLIENT_ID || "").replace(/[\s"']+/g, "");
  const envSecret = (process.env.GOOGLE_DESKTOP_CLIENT_SECRET || "").replace(/[\s"']+/g, "") || undefined;
  const effectiveSecret =
    stored.clientSecret ||
    (savedCfg?.clientId === stored.clientId ? savedCfg.clientSecret : undefined) ||
    (envClientId && envClientId === stored.clientId ? envSecret : undefined);

  try {
    const params = new URLSearchParams({
      client_id: stored.clientId,
      refresh_token: stored.refreshToken,
      grant_type: "refresh_token",
    });
    if (effectiveSecret) {
      params.set("client_secret", effectiveSecret);
    }

    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!res.ok || !data.access_token) {
      clearGoogleTokens();
      return {
        accessToken: null,
        email: null,
        error: "Google session expired. Please reconnect your account.",
      };
    }

    const updated: StoredGoogleTokens = {
      ...stored,
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in || 3500) * 1000,
    };
    saveGoogleTokens(updated);
    return { accessToken: updated.accessToken, email: updated.email };
  } catch (err) {
    return {
      accessToken: null,
      email: stored.email,
      error: err instanceof Error ? err.message : "Could not refresh Google session.",
    };
  }
}
