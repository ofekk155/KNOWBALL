/* KnowBall server: the only place that holds the Gemini API key.
   - ai:           text / images -> Gemini (used by practice plans, chat, drill import, board drawing)
   - chat:         the assistant's answers, streamed word by word so the coach sees the answer start at once
   - analyzeVideo: a coach's uploaded game video (in Cloud Storage) -> Gemini Files API -> JSON
   Both require a signed-in coach with a verified email, and are limited per day. */
"use strict";
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const { fetch: ufetch, Agent } = require("undici");

/* Gemini can take many minutes on a long video. Node's built-in fetch gives up after 5 minutes
   ("fetch failed"), so Gemini calls go through an agent that waits up to 40 minutes. */
const LONG_WAIT = new Agent({ headersTimeout: 40 * 60 * 1000, bodyTimeout: 40 * 60 * 1000, connectTimeout: 30 * 1000 });
const gfetch = (url, opts = {}) => ufetch(url, Object.assign({}, opts, { dispatcher: LONG_WAIT }));

admin.initializeApp();
setGlobalOptions({ region: "europe-west1", maxInstances: 5 });

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");
const GEMINI_MODEL = defineString("GEMINI_MODEL", { default: "gemini-3.7-flash" });
const FALLBACK_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"];
const API = "https://generativelanguage.googleapis.com";
const LIMITS = { ai: 300, video: 8 };            // per coach per day
const ADMIN_UIDS = ["Yn57zYtYsDdSF2PFT4nNAQJpWJE3"]; // higher limits for the owner
const MAX_VIDEO_BYTES = 4 * 1024 * 1024 * 1024;  // 4 GB

function requireCoach(req) {
  const a = req.auth;
  if (!a) throw new HttpsError("unauthenticated", "צריך להתחבר.");
  if (!a.token.email_verified) throw new HttpsError("permission-denied", "צריך לאמת את כתובת המייל.");
  return a.uid;
}

async function takeQuota(uid, kind) {
  const day = new Date().toISOString().slice(0, 10);
  const ref = admin.firestore().doc(`usage/${uid}_${day}`);
  const limit = LIMITS[kind] * (ADMIN_UIDS.includes(uid) ? 5 : 1);
  await admin.firestore().runTransaction(async (t) => {
    const s = await t.get(ref);
    const n = (s.exists && s.get(kind)) || 0;
    if (n >= limit) throw new HttpsError("resource-exhausted", "הגעת למכסה היומית. נסה שוב מחר.");
    t.set(ref, { [kind]: n + 1, uid, day }, { merge: true });
  });
}

/* a model that answered "busy" is skipped for 10 minutes, so the next calls go straight to one that works */
const BUSY_UNTIL = {};
const GONE = {};   // models this key cannot use (404/403): never tried again by this server instance
/* when every model is overloaded, wait a little and go round again (Google's "high demand" spikes usually pass within a minute) */
const ROUND_WAIT_MS = [4000, 8000, 12000, 16000, 20000];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function generate(key, parts, { json, system, lowRes, think, perTryMs, deadline } = {}) {
  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: json ? { responseMimeType: "application/json", temperature: 0.4 } : { temperature: 0.7 },
  };
  if (lowRes) body.generationConfig.mediaResolution = "MEDIA_RESOLUTION_LOW"; // enough to read sets, much faster
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (think) body.generationConfig.thinkingConfig = { thinkingLevel: think };   // "low" = fast answers for chat
  const models = [GEMINI_MODEL.value()].concat(FALLBACK_MODELS.filter((m) => m !== GEMINI_MODEL.value()));
  let lastErr = null, busy = false;
  const now = Date.now();
  const fresh = models.filter((m) => !(BUSY_UNTIL[m] > now) && !GONE[m]);
  const rounds = deadline ? ROUND_WAIT_MS.length + 1 : 2;
  roundLoop:
  for (let round = 0; round < rounds; round++) {
  if (round > 0) {
    if (!busy || (deadline && Date.now() + ROUND_WAIT_MS[round - 1] > deadline - 20000)) break;
    console.warn("all models busy, waiting before round", round + 1);
    await sleep(ROUND_WAIT_MS[round - 1]);
  }
  const list = round === 0 && fresh.length ? fresh : models.filter((m) => !GONE[m]);
  for (const model of list) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (deadline && Date.now() > deadline - 15000) { busy = true; break roundLoop; }
      let r, out, timer = null;
      /* a model that hangs (overloaded) is given up after perTryMs, and the next model is tried */
      const ctl = perTryMs ? new AbortController() : null;
      if (ctl) timer = setTimeout(() => ctl.abort(), Math.min(perTryMs, deadline ? Math.max(5000, deadline - 10000 - Date.now()) : perTryMs));
      try {
        r = await gfetch(`${API}/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify(body),
          signal: ctl ? ctl.signal : undefined,
        });
        out = await r.json().catch((e) => { if (ctl && ctl.signal.aborted) throw e; return {}; });
      } catch (e) {
        clearTimeout(timer);
        if (ctl && ctl.signal.aborted) {
          console.warn("gemini too slow, trying the next model:", model);
          busy = true; BUSY_UNTIL[model] = Date.now() + 3 * 60 * 1000; break;
        }
        console.error("gemini network error", model, (e && (e.cause && e.cause.code)) || (e && e.message));
        throw new HttpsError("unavailable", "החיבור ל-Gemini נקטע באמצע. נסה שוב.");
      }
      clearTimeout(timer);
      if (r.ok) {
        const text = (((out.candidates || [])[0] || {}).content || { parts: [] }).parts.map((p) => p.text || "").join("");
        return { text, model, usage: out.usageMetadata || null };
      }
      lastErr = `${model} ${r.status} ${JSON.stringify(out).slice(0, 300)}`;
      console.warn("gemini error", lastErr);
      if (r.status === 503 || r.status === 500) { busy = true; if (attempt === 0) { await new Promise((res) => setTimeout(res, 1500)); continue; } BUSY_UNTIL[model] = Date.now() + 10 * 60 * 1000; break; }
      if (r.status === 429) { busy = true; BUSY_UNTIL[model] = Date.now() + 10 * 60 * 1000; break; }          // this model's quota is used up: try the next model
      if (r.status === 404 || r.status === 403) { GONE[model] = true; break; }       // model not available for this key: try the next model
      if (r.status === 402) throw new HttpsError("failed-precondition", "אין יתרה בחשבון Gemini.");
      if (r.status === 400 && body.generationConfig.thinkingConfig) { delete body.generationConfig.thinkingConfig; attempt--; continue; }   // model does not take the thinking setting: ask again without it
      if (r.status === 400) throw new HttpsError("invalid-argument", "Gemini לא קיבל את הבקשה (ייתכן שהקובץ או הטקסט גדולים מדי).");
      throw new HttpsError("internal", "Gemini החזיר שגיאה.");
    }
  }
  }
  console.error("all models failed:", lastErr);
  if (busy) throw new HttpsError("resource-exhausted", "Gemini עמוס כרגע. נסה שוב בעוד דקה.");
  throw new HttpsError("internal", "לא נמצא מודל Gemini זמין.");
}

function parseJson(text) {
  try { return JSON.parse(text); } catch (e) {}
  const m = String(text).match(/[\[{][\s\S]*[\]}]/);
  if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
  throw new HttpsError("internal", "התשובה מ-Gemini לא הייתה JSON תקין.");
}

/* ---------- ai: text and images ---------- */
exports.ai = onCall({ secrets: [GEMINI_API_KEY], timeoutSeconds: 300, memory: "512MiB" }, async (req) => {
  const t0 = Date.now();
  const uid = requireCoach(req);
  const d = req.data || {};
  const prompt = String(d.prompt || "");
  if (!prompt || prompt.length > 200000) throw new HttpsError("invalid-argument", "בקשה לא תקינה.");
  const images = Array.isArray(d.images) ? d.images.slice(0, 16) : [];
  await takeQuota(uid, "ai");
  const parts = images
    .filter((im) => im && typeof im.data === "string" && /^image\//.test(im.mime || ""))
    .map((im) => ({ inline_data: { mime_type: im.mime, data: im.data } }));
  parts.push({ text: prompt });
  const r = await generate(GEMINI_API_KEY.value(), parts, { json: !!d.json, system: d.system ? String(d.system).slice(0, 20000) : undefined, think: d.json ? undefined : "low",
    perTryMs: 100000, deadline: t0 + 285000 });
  return d.json ? { json: parseJson(r.text), model: r.model } : { text: r.text, model: r.model };
});

/* ---------- chat: streamed text answers (same checks and daily limit as "ai") ---------- */
exports.chat = onRequest({ secrets: [GEMINI_API_KEY], timeoutSeconds: 300, memory: "512MiB", cors: ["https://ofekk155.github.io"] }, async (req, res) => {
  const fail = (status, code, error) => { if (!res.headersSent) res.status(status).json({ code, error }); else res.end(); };
  if (req.method !== "POST") return fail(405, "invalid-argument", "בקשה לא תקינה.");
  const h = req.get("authorization") || "";
  let who;
  try { who = await admin.auth().verifyIdToken(h.startsWith("Bearer ") ? h.slice(7) : ""); } catch (e) { return fail(401, "permission", "צריך להתחבר."); }
  if (!who.email_verified) return fail(403, "permission", "צריך לאמת את כתובת המייל.");
  const d = req.body || {};
  const prompt = String(d.prompt || "");
  if (!prompt || prompt.length > 200000) return fail(400, "invalid-argument", "בקשה לא תקינה.");
  try { await takeQuota(who.uid, "ai"); } catch (e) { return fail(429, "rate_limited", (e && e.message) || "הגעת למכסה היומית."); }
  const key = GEMINI_API_KEY.value();
  const body = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.7, thinkingConfig: { thinkingLevel: "low" } } };
  if (d.system) body.systemInstruction = { parts: [{ text: String(d.system).slice(0, 20000) }] };
  const models = [GEMINI_MODEL.value()].concat(FALLBACK_MODELS.filter((m) => m !== GEMINI_MODEL.value()));
  const now = Date.now(), fresh = models.filter((m) => !(BUSY_UNTIL[m] > now) && !GONE[m]);
  let r = null, busy = false;
  const t0 = Date.now();
  roundLoop:
  for (let round = 0; round <= ROUND_WAIT_MS.length; round++) {
  if (round > 0) {
    if (!busy || Date.now() - t0 + ROUND_WAIT_MS[round - 1] > 150000) break;
    console.warn("chat: all models busy, waiting before round", round + 1);
    await sleep(ROUND_WAIT_MS[round - 1]);
  }
  const list = round === 0 && fresh.length ? fresh : models.filter((m) => !GONE[m]);
  for (const model of list) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (Date.now() - t0 > 200000) break roundLoop;
      /* an overloaded model that does not start answering within 25 s is skipped */
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
      try {
        r = await gfetch(`${API}/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
          method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body), signal: ctl.signal,
        });
        clearTimeout(timer);
      } catch (e) {
        clearTimeout(timer); r = null;
        if (ctl.signal.aborted) { console.warn("gemini stream too slow, next model:", model); busy = true; BUSY_UNTIL[model] = Date.now() + 3 * 60 * 1000; break; }
        return fail(503, "unavailable", "החיבור ל-Gemini נקטע. נסה שוב.");
      }
      if (r.ok) break;
      const st = r.status; console.warn("gemini stream error", model, st, (await r.text().catch(() => "")).slice(0, 300)); r = null;
      if (st === 400 && body.generationConfig.thinkingConfig) { delete body.generationConfig.thinkingConfig; attempt--; continue; }
      if (st === 503 || st === 500) { busy = true; if (attempt === 0) { await new Promise((ok) => setTimeout(ok, 1000)); continue; } BUSY_UNTIL[model] = Date.now() + 10 * 60 * 1000; break; }
      if (st === 429) { busy = true; BUSY_UNTIL[model] = Date.now() + 10 * 60 * 1000; break; }
      if (st === 404 || st === 403) { GONE[model] = true; break; }
      return fail(502, "internal", "Gemini החזיר שגיאה.");
    }
    if (r) break roundLoop;
  }
  }
  if (!r) return fail(busy ? 429 : 502, busy ? "rate_limited" : "internal", busy ? "Gemini עמוס כרגע. נסה שוב בעוד דקה." : "לא נמצא מודל Gemini זמין.");
  res.status(200).set({ "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache", "x-accel-buffering": "no" });
  const dec = new TextDecoder();
  let buf = "";
  try {
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        let j; try { j = JSON.parse(line.slice(5)); } catch (e) { continue; }
        const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
        const t = parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
        if (t) res.write(t);
      }
    }
  } catch (e) { console.warn("stream cut", e && e.message); }
  res.end();
});

/* ---------- analyzeVideo: Storage -> Gemini Files API -> JSON ---------- */
async function uploadToGemini(key, bucketFile, mime, size, displayName) {
  const start = await gfetch(`${API}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(size),
      "X-Goog-Upload-Header-Content-Type": mime,
      "content-type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  });
  const url = start.headers.get("x-goog-upload-url");
  if (!start.ok || !url) throw new HttpsError("internal", "ההעלאה ל-Gemini נכשלה (start).");
  const up = await gfetch(url, {
    method: "POST",
    headers: { "Content-Length": String(size), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: bucketFile.createReadStream(),
    duplex: "half",
  });
  const info = await up.json().catch(() => ({}));
  if (!up.ok || !info.file) throw new HttpsError("internal", "ההעלאה ל-Gemini נכשלה.");
  let f = info.file;
  for (let i = 0; i < 120 && f.state === "PROCESSING"; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const g = await gfetch(`${API}/v1beta/${f.name}`, { headers: { "x-goog-api-key": key } });
    f = await g.json();
  }
  if (f.state !== "ACTIVE") throw new HttpsError("internal", "Gemini לא הצליח לעבד את הסרטון.");
  return f;
}

/* game videos are kept VIDEO_KEEP_DAYS days, then deleted (the scout report, its notes and drawings stay).
   Runs at the start of every analysis, so no scheduler is needed. Never blocks the analysis. */
const VIDEO_KEEP_DAYS = 2;
async function cleanOldVideos() {
  try {
    const cutoff = Date.now() - VIDEO_KEEP_DAYS * 24 * 3600 * 1000;
    const [files] = await admin.storage().bucket().getFiles({ prefix: "users/", autoPaginate: true });
    const old = files.filter((f) => /^users\/[^/]+\/videos\//.test(f.name) && Date.parse(f.metadata && f.metadata.timeCreated) < cutoff);
    await Promise.all(old.slice(0, 200).map((f) => f.delete().catch(() => {})));
    if (old.length) console.log("deleted old videos:", Math.min(old.length, 200));
  } catch (e) { console.warn("video cleanup skipped:", e && e.message); }
}

exports.analyzeVideo = onCall({ secrets: [GEMINI_API_KEY], timeoutSeconds: 3600, memory: "1GiB" }, async (req) => {
  const uid = requireCoach(req);
  const d = req.data || {};
  const path = String(d.path || "");
  if (!path.startsWith(`users/${uid}/videos/`)) throw new HttpsError("permission-denied", "אין גישה לסרטון הזה.");
  const prompt = String(d.prompt || "");
  if (!prompt || prompt.length > 100000) throw new HttpsError("invalid-argument", "בקשה לא תקינה.");
  const file = admin.storage().bucket().file(path);
  await cleanOldVideos();
  const [exists] = await file.exists();
  if (!exists) throw new HttpsError("not-found", "הסרטון לא נמצא.");
  const [meta] = await file.getMetadata();
  const size = Number(meta.size || 0), mime = meta.contentType || "video/mp4";
  if (!size || size > MAX_VIDEO_BYTES || !/^video\//.test(mime)) throw new HttpsError("invalid-argument", "הקובץ לא נתמך.");
  await takeQuota(uid, "video");

  /* progress + result are also written to Firestore, so the page can recover if the connection drops */
  const jobId = String(d.jobId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) || String(Date.now());
  const job = admin.firestore().doc(`users/${uid}/videoJobs/${jobId}`);
  const setJob = (o) => job.set(Object.assign({ updatedAt: Date.now(), path }, o), { merge: true }).catch(() => {});
  await setJob({ status: "uploading" });

  const key = GEMINI_API_KEY.value();
  let gfile = null;
  try {
    gfile = await uploadToGemini(key, file, mime, size, path.split("/").pop());
    await setJob({ status: "analyzing" });
    const ranges = Array.isArray(d.ranges) ? d.ranges.slice(0, 12) : [];
    const fps = Math.min(Math.max(Number(d.fps) || 1, 0.5), 5);
    const parts = [];
    if (ranges.length) {
      ranges.forEach((r) => {
        const s = Math.max(0, Math.floor(Number(r.start) || 0)), e = Math.floor(Number(r.end) || 0);
        if (e > s) parts.push({ file_data: { mime_type: mime, file_uri: gfile.uri }, video_metadata: { start_offset: `${s}s`, end_offset: `${e}s`, fps } });
      });
    }
    if (!parts.length) parts.push({ file_data: { mime_type: mime, file_uri: gfile.uri }, video_metadata: { fps } });
    parts.push({ text: prompt });
    const r = await generate(key, parts, { json: true, lowRes: true });
    const json = parseJson(r.text);

    /* pass 2: draw each marked play from its own seconds of video, at higher frame rate and full resolution */
    const drawPrompt = String(d.drawPrompt || "").slice(0, 60000);
    const plays = Array.isArray(json && json.plays) ? json.plays : [];
    const todo = drawPrompt ? plays.filter((p) => p && p.draw).slice(0, Math.min(Number(d.maxDraw) || 6, 8)) : [];
    if (todo.length) {
      let done = 0;
      await setJob({ status: "drawing", drawn: 0, drawTotal: todo.length });
      const drawOne = async (p) => {
        const t0 = Math.max(0, Math.floor(Number(p.t) || 0) - 1);
        let t1 = Math.floor(Number(p.tEnd) || 0) + 1;
        if (!(t1 > t0 + 2)) t1 = t0 + 14;
        t1 = Math.min(t1, t0 + 40);
        const dparts = [
          { file_data: { mime_type: mime, file_uri: gfile.uri }, video_metadata: { start_offset: `${t0}s`, end_offset: `${t1}s`, fps: 4 } },
          { text: drawPrompt + "\n\nהפעולה לסרטט (מהמעבר הראשון על המשחק): " + JSON.stringify({ side: p.side, action: p.action, detail: p.detail, players: p.players }).slice(0, 2000) +
            `\nהקטע שמצורף הוא שניות ${t0}-${t1} של הקובץ.` },
        ];
        try {
          const g = await generate(key, dparts, { json: true });
          const out = parseJson(g.text);
          p.diagram = out && out.diagram ? out.diagram : (out && out.steps ? out : null);
        } catch (e) {
          console.warn("draw failed", p.action, e && e.message);
        }
        done++;
        await setJob({ status: "drawing", drawn: done, drawTotal: todo.length });
      };
      for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(drawOne));   // three at a time
    }
    await setJob({ status: "done", resultJson: JSON.stringify(json).slice(0, 900000), model: r.model });
    return { json, model: r.model, usage: r.usage, jobId };
  } catch (e) {
    await setJob({ status: "error", error: (e && e.message) || "error" });
    throw e;
  } finally {
    if (gfile && gfile.name) {
      gfetch(`${API}/v1beta/${gfile.name}`, { method: "DELETE", headers: { "x-goog-api-key": key } }).catch(() => {});
    }
  }
});
