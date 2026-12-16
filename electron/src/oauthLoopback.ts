import { shell } from "electron";
import crypto from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  clearGoogleTokens,
  getGoogleTokens,
  saveGoogleTokens,
  type StoredGoogleTokens,
} from "./vault";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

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
    .card { max-width:420px; padding:28px; border-radius:16px; background:#0F1726; border:1px solid #22334D; text-align:center; }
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

/**
 * Performs Google OAuth 2.0 Desktop Loopback flow (127.0.0.1 ephemeral port + PKCE S256 + CSRF state).
 */
export async function signInGoogleLoopback(options: {
  clientId: string;
  includeGmail?: boolean;
}): Promise<StoredGoogleTokens> {
  const clientId = options.clientId.trim();
  if (!clientId) {
    throw new Error(
      "Google Desktop OAuth Client ID is required. Set GOOGLE_DESKTOP_CLIENT_ID or enter your Desktop OAuth Client ID."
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
        const addr = server.address() as AddressInfo;
        const redirectUri = `http://127.0.0.1:${addr.port}/oauth/callback`;

        const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: clientId,
            code,
            code_verifier: verifier,
            grant_type: "authorization_code",
            redirect_uri: redirectUri,
          }).toString(),
        });

        const tokenJson = (await tokenRes.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
          error?: string;
        };

        if (!tokenRes.ok || !tokenJson.access_token) {
          throw new Error(
            tokenJson.error_description ||
              tokenJson.error ||
              "Failed to exchange Google OAuth code."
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

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      const redirectUri = `http://127.0.0.1:${addr.port}/oauth/callback`;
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

  if (!stored.refreshToken) {
    clearGoogleTokens();
    return {
      accessToken: null,
      email: null,
      error: "Session expired. Please sign in with Google again.",
    };
  }

  try {
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: stored.clientId,
        refresh_token: stored.refreshToken,
        grant_type: "refresh_token",
      }).toString(),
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
