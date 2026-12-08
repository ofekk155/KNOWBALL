/* KnowBall on Firebase: auth gate + adapter that gives the app the same db/user API it uses as an artifact. */
(function () {
  "use strict";
  window.KB_FIREBASE = true;
  /* Turn on once the server (Cloud Functions with the Gemini key) is deployed. */
  var KB_BACKEND = true;
  var firebaseConfig = {
    apiKey: "AIzaSyBk9DQK4yyG8gBR7V2AX-puMvTBjVODa2I",
    authDomain: "knowball-32101.firebaseapp.com",
    projectId: "knowball-32101",
    storageBucket: "knowball-32101.firebasestorage.app",
    messagingSenderId: "1070685428177",
    appId: "1:1070685428177:web:a1f35f9b6ba3556b5a68f0"
  };
  firebase.initializeApp(firebaseConfig);
  var auth = firebase.auth();
  auth.languageCode = "he";
  var fs = firebase.firestore();
  try { fs.settings({ ignoreUndefinedProperties: true }); } catch (e) {}

  /* Firestore can't store arrays inside arrays (diagram paths are [[x,y], ...]). Wrap them on write, unwrap on read. */
  function enc(v) {
    if (Array.isArray(v)) return v.map(function (x) { return Array.isArray(x) ? { __arr: enc(x) } : enc(x); });
    if (v && typeof v === "object" && !(v instanceof Date)) { var o = {}; Object.keys(v).forEach(function (k) { if (v[k] !== undefined) o[k] = enc(v[k]); }); return o; }
    return v;
  }
  function dec(v) {
    if (Array.isArray(v)) return v.map(dec);
    if (v && typeof v === "object") {
      var ks = Object.keys(v);
      if (ks.length === 1 && ks[0] === "__arr" && Array.isArray(v.__arr)) return dec(v.__arr);
      var o = {}; ks.forEach(function (k) { o[k] = dec(v[k]); }); return o;
    }
    return v;
  }
  function wrapSnap(s) {
    var data = s.exists ? dec(s.data()) : undefined;
    return { id: s.id, exists: s.exists, data: function () { return data; }, metadata: s.metadata, ref: wrapDoc(s.ref) };
  }
  function wrapQuery(qs) {
    var docs = qs.docs.map(wrapSnap);
    return { docs: docs, size: docs.length, empty: !docs.length, metadata: qs.metadata, forEach: function (f) { docs.forEach(f); } };
  }
  function wrapDoc(ref) {
    return {
      id: ref.id, path: ref.path,
      onSnapshot: function (cb, err) { return ref.onSnapshot(function (s) { cb(wrapSnap(s)); }, err); },
      get: function () { return ref.get().then(wrapSnap); },
      set: function (d, o) { return ref.set(enc(d), o || {}); },
      update: function (d) { return ref.update(enc(d)); },
      delete: function () { return ref.delete(); },
      collection: function (c) { return wrapCol(ref.collection(c)); }
    };
  }
  function wrapCol(col) {
    return {
      path: col.path,
      doc: function (id) { return wrapDoc(id ? col.doc(id) : col.doc()); },
      add: function (d) { return col.add(enc(d)).then(wrapDoc); },
      onSnapshot: function (cb, err) { return col.onSnapshot(function (qs) { cb(wrapQuery(qs)); }, err); },
      get: function () { return col.get().then(wrapQuery); }
    };
  }

  /* Library = the static file shipped with the site + items the admin added later (Firestore "library").
     Only the admin uid may write there (enforced by the Firestore rules, not only here). */
  var ADMIN_UIDS = ["Yn57zYtYsDdSF2PFT4nNAQJpWJE3"];
  var libPromise = fetch("library.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
  function denied() { return Promise.reject({ code: "permission-denied" }); }
  var libCol = fs.collection("library");
  var staticLib = {
    path: "library",
    onSnapshot: function (cb, err) {
      var dead = false, stat = null, live = null, unsub = null;
      function emit() {
        if (dead || !stat || !live) return;
        var byId = {};
        stat.forEach(function (it) { byId[it.id] = it.data; });
        live.forEach(function (s) { byId[s.id] = dec(s.data()); });
        var docs = Object.keys(byId).map(function (id) { var d = byId[id]; return { id: id, exists: true, data: function () { return d; }, metadata: { fromCache: false } }; });
        cb({ docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false }, forEach: function (f) { docs.forEach(f); } });
      }
      libPromise.then(function (items) { stat = items; emit(); }, err);
      unsub = libCol.onSnapshot(function (qs) { live = qs.docs; emit(); }, function () { live = []; emit(); });
      return function () { dead = true; if (unsub) unsub(); };
    },
    doc: function (id) { return wrapDoc(libCol.doc(id)); },
    add: function (d) { return libCol.add(enc(d)).then(wrapDoc); }
  };

  function makeDb(uid) {
    return {
      doc: function (path) {
        if (path === "data/users/" + uid + "/profile") return wrapDoc(fs.doc("users/" + uid));
        return wrapDoc(fs.doc(path));
      },
      collection: function (path) { return path === "library" ? staticLib : wrapCol(fs.collection(path)); }
    };
  }
  var downloads = {
    save: function (o) {
      try {
        var url = URL.createObjectURL(o.data), a = document.createElement("a");
        a.href = url; a.download = o.filename || "download"; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
        return Promise.resolve();
      } catch (e) { return Promise.reject(e); }
    }
  };

  /* ---------- AI through the server (the Gemini key never reaches the browser) ---------- */
  var fns = null;
  function callable(name, timeoutMs) {
    if (!fns) fns = firebase.app().functions("europe-west1");
    return fns.httpsCallable(name, { timeout: timeoutMs });
  }
  function blobToB64(b) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result).split(",")[1] || ""); };
      r.onerror = rej; r.readAsDataURL(b);
    });
  }
  function aiErr(e) {
    var m = (e && e.message) || "", c = String((e && e.code) || "").replace("functions/", "");
    var err = new Error(m || "שגיאה בשרת");
    err.code = c === "resource-exhausted" ? "rate_limited" : c === "unauthenticated" || c === "permission-denied" ? "permission" : c || "error";
    return err;
  }
  function withAbort(p, signal) {
    if (!signal) return p;
    return new Promise(function (res, rej) {
      if (signal.aborted) { var a = new Error("aborted"); a.name = "AbortError"; rej(a); return; }
      signal.addEventListener("abort", function () { var a = new Error("aborted"); a.name = "AbortError"; rej(a); }, { once: true });
      p.then(res, rej);
    });
  }
  /* the chat sends the whole conversation as [{role, content}]; the server takes one text, so write it out in order */
  function promptText(prompt) {
    if (!Array.isArray(prompt)) return typeof prompt === "string" ? prompt : String(prompt == null ? "" : (prompt.content || prompt.text || ""));
    var last = prompt.length - 1;
    return prompt.map(function (m, i) {
      var c = m && typeof m.content === "string" ? m.content : (m && Array.isArray(m.content) ? m.content.map(function (x) { return x && x.text || ""; }).join("\n") : "");
      if (i === 0) return c;                                   // first message carries the instructions + first question
      return (m.role === "assistant" ? "תשובה קודמת שלך:\n" : (i === last ? "השאלה החדשה של המאמן (ענה עליה):\n" : "המאמן:\n")) + c;
    }).join("\n\n");
  }
  var CHAT_STYLE = "אתה עוזר למאמן כדורסל ישראלי. כתוב תמיד בעברית, בטקסט רגיל וקריא כמו הודעה ממאמן עמית: פסקאות קצרות, ואם יש רשימה אז שורות שמתחילות במספר או במקף. " +
    "אסור לענות ב-JSON, בקוד, בסוגריים מסולסלים או בטבלה, ואסור להשתמש בכוכביות או בסימוני Markdown. " +
    "שמות של תרגילים ומהלכים מוכרים אפשר להשאיר באנגלית (למשל Spain PnR), אבל כל ההסבר בעברית. " +
    "לכל תרגיל: שם, כמה דקות, איך מסדרים, מה עושים, ודגש אחד או שניים. שמור על הסימונים [[SRC:...]] ו-[[YT:...]] בדיוק כפי שהתבקשת. " +
    "אתה עוזר רק בנושאי כדורסל ואימון: אימונים, תרגילים, מהלכים, טקטיקה, ניהול קבוצה ומשחק, התפתחות שחקנים, סקאוטינג וחוקי המשחק. " +
    "אם שואלים אותך על נושא אחר (למשל מתכונים, שיעורי בית, פוליטיקה, קוד או ידע כללי שלא קשור לכדורסל), ענה במשפט אחד בלבד שאתה עוזר רק בנושאי כדורסל ואימון, והצע שאלה כדורסלית שתוכל לעזור בה. אל תענה על השאלה עצמה.";
  /* chat answers stream in word by word from the "chat" server function, so the coach sees the answer start at once.
     If streaming is not available (old server, network trouble before any text arrived) it falls back to the normal call. */
  var CHAT_URL = "https://europe-west1-knowball-32101.cloudfunctions.net/chat";
  function streamChat(prompt, opts) {
    var u = firebase.auth().currentUser;
    if (!u || typeof u.getIdToken !== "function" || typeof fetch !== "function" || !window.TextDecoder) return null;
    var got = "";
    return u.getIdToken().then(function (tok) {
      return fetch(CHAT_URL, {
        method: "POST", signal: opts.signal,
        headers: { "content-type": "application/json", authorization: "Bearer " + tok },
        body: JSON.stringify({ prompt: promptText(prompt), system: CHAT_STYLE })
      });
    }).then(function (r) {
      if (!r.ok) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          var e = new Error(j.error || "שגיאה בשרת"); e.code = j.code || "fallback";
          if (r.status === 404 || (r.status >= 500 && !j.code)) e.code = "fallback";   // no chat server yet, or it crashed: use the normal call
          throw e;
        });
      }
      if (!r.body || !r.body.getReader) return r.text().then(function (t) { got = t; return { text: t }; });
      var rd = r.body.getReader(), dec = new TextDecoder();
      return (function pump() {
        return rd.read().then(function (x) {
          if (x.done) { got += dec.decode(); if (!got.trim()) { var e = new Error("empty"); e.code = got ? "empty_completion" : "fallback"; throw e; } return { text: got }; }
          got += dec.decode(x.value, { stream: true });
          if (opts.onText) { try { opts.onText({ text: got }); } catch (er) {} }
          return pump();
        });
      })();
    }).catch(function (e) {
      if (e && e.name === "AbortError") throw e;
      if (!got && (!e || !e.code || e.code === "fallback" || e instanceof TypeError)) return "fallback";
      if (got) return { text: got };          // the stream broke in the middle: keep what arrived
      throw e;
    });
  }
  function runAi(prompt, opts, json) {
    opts = opts || {};
    if (!json && Array.isArray(prompt) && opts.onText && !(opts.images || []).length && !opts.noStream) {
      var st = streamChat(prompt, opts);
      if (st) return st.then(function (r) { return r === "fallback" ? runAi(prompt, Object.assign({}, opts, { noStream: true }), false) : r; });
    }
    var imgs = (opts.images || []).slice(0, 16);
    var p = Promise.all(imgs.map(function (b) {
      return b && b.type ? blobToB64(b).then(function (d) { return { mime: b.type || "image/jpeg", data: d }; }) : null;
    })).then(function (images) {
      return callable("ai", 300000)({ prompt: promptText(prompt), images: images.filter(Boolean), json: !!json, system: (!json && Array.isArray(prompt)) ? CHAT_STYLE : undefined, tier: opts.modelTier || "default" });
    }).then(function (r) { return json ? r.data.json : { text: r.data.text }; }, function (e) { throw aiErr(e); });
    return withAbort(p, opts.signal);
  }
  var sampleNs = function (prompt, opts) { return runAi(prompt, opts, false); };
  sampleNs.json = function (prompt, opts) { return runAi(prompt, opts, true); };
  sampleNs.limits = function () { return Promise.resolve({ images: { maxCount: 16 } }); };

  function makeVideo(uid) {
    var storage = firebase.storage();
    return {
      upload: function (file, onProgress) {
        var safe = String(file.name || "game.mp4").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);
        var path = "users/" + uid + "/videos/" + Date.now() + "_" + safe;
        var task = storage.ref(path).put(file, { contentType: file.type || "video/mp4" });
        var promise = new Promise(function (res, rej) {
          task.on("state_changed", function (s) { if (onProgress && s.totalBytes) onProgress(s.bytesTransferred / s.totalBytes); }, function (e) {
            var er = new Error(e && e.code === "storage/canceled" ? "canceled" : "ההעלאה נכשלה. בדוק את החיבור ונסה שוב."); er.code = e && e.code === "storage/canceled" ? "canceled" : "upload"; rej(er);
          }, function () { task.snapshot.ref.getDownloadURL().then(function (url) { res({ path: path, url: url }); }, rej); });
        });
        return { promise: promise, cancel: function () { task.cancel(); } };
      },
      analyze: function (o) {
        return callable("analyzeVideo", 3600000)(o).then(function (r) { return r.data.json; }, function (e) {
          /* the browser may give up before the server finishes: fall back to the saved job result */
          return new Promise(function (res, rej) {
            var tries = 0, ref = fs.doc("users/" + uid + "/videoJobs/" + o.jobId);
            (function poll() {
              ref.get().then(function (s) {
                var d = s.exists ? s.data() : null;
                if (d && d.status === "done" && d.resultJson) { try { res(JSON.parse(d.resultJson)); } catch (x) { rej(aiErr(e)); } return; }
                if ((d && d.status === "error") || ++tries > 120) { rej(aiErr(d && d.error ? { message: d.error } : e)); return; }
                setTimeout(poll, 15000);
              }, function () { rej(aiErr(e)); });
            })();
          });
        });
      },
      watch: function (jobId, cb) {
        return fs.doc("users/" + uid + "/videoJobs/" + jobId).onSnapshot(function (s) { var d = s.data(); if (d && d.status) cb(d.status, d); }, function () {});
      }
    };
  }

  /* ---------- auth UI ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var mode = "login"; // login | signup | reset
  function msg(t, ok) { var m = $("kbMsg"); m.textContent = t || ""; m.className = "msg " + (ok ? "ok" : "err"); }
  function setMode(m) {
    mode = m; msg("");
    $("kbTitle").textContent = m === "signup" ? "הרשמה" : m === "reset" ? "איפוס סיסמה" : "כניסה";
    $("kbSubmit").textContent = m === "signup" ? "יצירת חשבון" : m === "reset" ? "שליחת קישור לאיפוס" : "כניסה";
    $("kbPassWrap").hidden = m === "reset";
    $("kbPass").autocomplete = m === "signup" ? "new-password" : "current-password";
    $("kbPass").placeholder = m === "signup" ? "לפחות 8 תווים" : "";
    $("kbToggle").textContent = m === "login" ? "אין לך חשבון? הרשמה" : "יש לך חשבון? כניסה";
    $("kbForgot").hidden = m === "reset";
  }
  function errText(e) {
    var c = (e && e.code) || "";
    if (c === "auth/invalid-credential" || c === "auth/wrong-password" || c === "auth/user-not-found" || c === "auth/invalid-login-credentials") return "האימייל או הסיסמה לא נכונים.";
    if (c === "auth/email-already-in-use") return "כבר יש חשבון עם האימייל הזה. נסה להיכנס.";
    if (c === "auth/weak-password" || c === "auth/password-does-not-meet-requirements") return mode === "login" ? "הסיסמה שלך לא עומדת בכללי האבטחה החדשים (לפחות 8 תווים). לחץ 'שכחתי סיסמה' ובחר סיסמה חדשה." : "הסיסמה צריכה להיות לפחות 8 תווים.";
    if (c === "auth/invalid-email" || c === "auth/missing-email") return "כתובת האימייל לא תקינה.";
    if (c === "auth/too-many-requests") return "יותר מדי ניסיונות. נסה שוב בעוד כמה דקות.";
    if (c === "auth/network-request-failed") return "אין חיבור לאינטרנט.";
    return "משהו השתבש. נסה שוב.";
  }
  function wireAuth() {
    $("kbToggle").addEventListener("click", function () { setMode(mode === "login" ? "signup" : "login"); });
    $("kbForgot").addEventListener("click", function () { setMode("reset"); });
    $("kbForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var em = $("kbEmail").value.trim(), pw = $("kbPass").value, btn = $("kbSubmit");
      if (!em) { msg("צריך אימייל."); return; }
      if (mode === "signup" && pw.length < 8) { msg("הסיסמה צריכה להיות לפחות 8 תווים."); return; }
      if (mode === "login" && !pw) { msg("צריך סיסמה."); return; }
      btn.disabled = true; msg("");
      var p = mode === "signup" ? auth.createUserWithEmailAndPassword(em, pw).then(function (cred) { return cred.user.sendEmailVerification(); })
        : mode === "reset" ? auth.sendPasswordResetEmail(em).then(function () { msg("אם יש חשבון עם האימייל הזה, נשלח אליו קישור לאיפוס. בדוק גם בספאם.", true); })
        : auth.signInWithEmailAndPassword(em, pw);
      p.catch(function (er) { msg(errText(er)); }).then(function () { btn.disabled = false; });
    });
    setMode("login");
  }
  function userBar(user) {
    var hdr = document.querySelector("header");
    if (!hdr || $("kbUserBar")) return;
    var bar = document.createElement("div");
    bar.className = "kb-userbar no-export"; bar.id = "kbUserBar";
    var span = document.createElement("span"); span.dir = "ltr"; span.textContent = user.email || "";
    var out = document.createElement("button"); out.type = "button"; out.className = "btn small ghost"; out.textContent = "התנתקות";
    out.addEventListener("click", function () { auth.signOut().then(function () { location.reload(); }); });
    bar.appendChild(span); bar.appendChild(out); hdr.appendChild(bar);
  }

  /* email verification: the app (and the database rules) work only after the address is confirmed */
  function showVerify(user) {
    $("kbAuth").hidden = false; $("kbForm").hidden = true;
    var v = $("kbVerify"); v.hidden = false;
    $("kbVerEmail").textContent = user.email || "";
    $("kbVerMsg").textContent = ""; $("kbVerMsg").className = "msg";
  }
  function wireVerify() {
    var vm = function (t, ok) { $("kbVerMsg").textContent = t; $("kbVerMsg").className = "msg " + (ok ? "ok" : "err"); };
    $("kbVerDone").addEventListener("click", function () {
      var u = auth.currentUser; if (!u) return;
      u.reload().then(function () {
        if (!auth.currentUser.emailVerified) { vm("עוד לא רואים אישור. לחץ על הקישור במייל ואז נסה שוב."); return; }
        return auth.currentUser.getIdToken(true).then(function () { location.reload(); });
      }).catch(function () { vm("משהו השתבש. נסה שוב."); });
    });
    $("kbVerResend").addEventListener("click", function () {
      var u = auth.currentUser; if (!u) return;
      u.sendEmailVerification().then(function () { vm("נשלח מייל חדש. בדוק גם בספאם.", true); }, function (e) { vm(e && e.code === "auth/too-many-requests" ? "כבר נשלח מייל לפני רגע. חכה כמה דקות." : "השליחה נכשלה. נסה שוב."); });
    });
    $("kbVerOut").addEventListener("click", function () { auth.signOut().then(function () { location.reload(); }); });
  }
  var started = false;
  document.addEventListener("DOMContentLoaded", function () {
    wireAuth(); wireVerify();
    auth.onAuthStateChanged(function (user) {
      if (!user) { if (started) { location.reload(); return; } $("kbAuth").hidden = false; return; }
      if (!user.emailVerified) { showVerify(user); return; }
      $("kbAuth").hidden = true;
      if (started) return;
      started = true;
      userBar(user);
      var db = makeDb(user.uid);
      if (KB_BACKEND) window.KB_VIDEO = makeVideo(user.uid);
      var userNs = { id: function () { return Promise.resolve(user.uid); }, canEdit: function () { return ADMIN_UIDS.indexOf(user.uid) !== -1; } };
      window.claude = {
        use: function (n) {
          if (n === "db") return Promise.resolve(db);
          if (n === "user") return Promise.resolve(userNs);
          if (n === "downloads") return Promise.resolve(downloads);
          if (n === "sample") return Promise.resolve(KB_BACKEND ? sampleNs : null);
          return Promise.resolve(null); /* sample (AI) and assets (video) come in the next stage */
        }
      };
    });
  });
})();
