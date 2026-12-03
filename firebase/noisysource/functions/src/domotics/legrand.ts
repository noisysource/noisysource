import { onCall, HttpsError } from "firebase-functions/v2/https";
import * as admin from "firebase-admin";
import { requireHouseReader, requireOwnerOrAgent } from "../auth";
import { agentModulesError } from "./legrandModules";

const TOKEN_URL = "https://api.netatmo.com/oauth2/token";
const API_BASE = "https://api.netatmo.com/api";
const CONFIG_DOC = "domotics_config/netatmo";

interface NetatmoConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  homeId: string;
}

async function getAccessToken(): Promise<{ token: string; homeId: string }> {
  const snap = await admin.firestore().doc(CONFIG_DOC).get();
  if (!snap.exists) throw new HttpsError("not-found", "Netatmo config missing — run setup");
  const config = snap.data() as NetatmoConfig;

  const resp = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
    }),
  });

  const data = await resp.json() as Record<string, string>;
  if (!data.access_token) throw new HttpsError("internal", "Token refresh failed");

  if (data.refresh_token && data.refresh_token !== config.refreshToken) {
    await admin.firestore().doc(CONFIG_DOC).update({ refreshToken: data.refresh_token });
  }

  return { token: data.access_token, homeId: config.homeId };
}

/**
 * The home's layout: every module's name, type and room. Atlas needs it to
 * know what the ids in legrandGetStatus are. The bridge reads both too, for
 * the television's dashboard (read only: requireHouseReader).
 */
export const legrandGetHome = onCall(async (request) => {
  requireHouseReader(request.auth);
  const { token, homeId } = await getAccessToken();
  const resp = await fetch(`${API_BASE}/homesdata?home_id=${homeId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) throw new HttpsError("internal", `Netatmo error: ${resp.status}`);
  return resp.json();
});

export const legrandGetStatus = onCall(async (request) => {
  requireHouseReader(request.auth);
  const { token, homeId } = await getAccessToken();
  const resp = await fetch(`${API_BASE}/homestatus?home_id=${homeId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) throw new HttpsError("internal", `Netatmo error: ${resp.status}`);
  return resp.json();
});

export const legrandSetState = onCall<{
  // Netatmo's /setstate answers 400 unless each module carries the id of the
  // gateway it sits behind — and 400 again if `type` is included. The modules
  // array is forwarded verbatim, so the caller supplies `bridge`.
  modules: Array<{
    id: string; bridge?: string; on?: boolean; target_position?: number;
    /** Dimmers (NLFN) only, 0–100. */
    brightness?: number;
  }>;
}>(async (request) => {
  const caller = requireOwnerOrAgent(request.auth);
  const { data } = request;
  // The app's own calls are forwarded as they are. Atlas's are checked first:
  // it may switch lights and move blinds, and nothing else Netatmo would take.
  if (caller === "agent") {
    const error = agentModulesError(data?.modules);
    if (error) throw new HttpsError("invalid-argument", error);
  }
  const { token, homeId } = await getAccessToken();
  const resp = await fetch(`${API_BASE}/setstate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ home: { id: homeId, modules: data.modules } }),
  });
  if (!resp.ok) throw new HttpsError("internal", `Netatmo error: ${resp.status}`);
  return resp.json();
});

