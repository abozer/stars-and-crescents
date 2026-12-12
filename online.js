/* Stars & Crescents: online play (optional).
   Players sign in with their email and an 8-digit code (no password), pick a nickname,
   get their saved puzzles copied to the cloud and back, and see leaderboards per puzzle.
   Uses Supabase (https://supabase.com). Setup steps: ONLINE-SETUP.md.
   Until the two values below are filled in, this file does nothing and the game stays offline. */

const SUPABASE_URL = "";   // Project URL, e.g. "https://abcdefghijklmnop.supabase.co"
const SUPABASE_KEY = "";   // Publishable ("anon public") key. It is meant to be public; the database rules protect the data.
const CODE_DIGITS = 8;     // must match Supabase → Authentication → Providers → Email → Email OTP length

const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";
const NICK_RE = /^[A-Za-z0-9_.-]([A-Za-z0-9_. -]{1,18})[A-Za-z0-9_.-]$/;

if (window.__SC_TEST__) window.__scOnlineStart = main;            // tests start it with a stand-in server
else if (SUPABASE_URL && SUPABASE_KEY && window.StarsCrescents)
  import(SUPABASE_JS).then(m => main(m.createClient)).catch(e => console.warn("Online play unavailable:", e));

function main(createClient) {
  const game = window.StarsCrescents;
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, storageKey: "solluna-v2-auth" } });
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let user = null, nickname = null, email = "", syncing = false, lastSync = null;

  /* ---------- page parts ---------- */
  document.head.insertAdjacentHTML("beforeend", `<style>
    .acct-state{margin:0 0 6px}
    .acct-email{font-weight:700;word-break:break-all}
    #codeInput{letter-spacing:.35em;font-size:22px;text-align:center;font-variant-numeric:tabular-nums}
    .link-btn{border:0;background:none;padding:0;color:var(--muted);text-decoration:underline;cursor:pointer;font:inherit;font-size:13px}
    .err-msg{color:var(--err);font-size:13.5px;margin:8px 0 0;min-height:0}
    .acct-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .acct-danger{margin-top:18px;padding-top:12px;border-top:1px solid var(--line)}
    #icon-acct.on{box-shadow:var(--shadow),inset 0 0 0 2px var(--accent)}
    .board-list{list-style:none;margin:8px 0 0;padding:0;max-height:min(50vh,420px);overflow:auto}
    .board-list li{display:grid;grid-template-columns:2.2em 1fr auto;gap:8px;align-items:center;padding:7px 8px;border-radius:10px;margin:0;font-size:15px}
    .board-list li.me{background:var(--given);font-weight:800}
    .board-list .rk{color:var(--muted);font-weight:800;text-align:right}
    .board-list .tm{font-variant-numeric:tabular-nums;font-weight:700}
    .board-list .h{color:var(--muted);font-size:12.5px;font-weight:600}
    .board-list .gap{display:block;text-align:center;color:var(--muted);padding:0}
    #lbBtn{margin-left:-6px}
    #winBoard{margin-top:6px}
    #winBoard button{font-weight:700}
  </style>`);

  $("#listBtn").insertAdjacentHTML("beforebegin", `
    <button class="icon-btn" id="icon-acct" title="Account" aria-label="Account">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/></svg>
    </button>`);
  $("#pnum").insertAdjacentHTML("afterend", `
    <button class="icon-btn sm" id="lbBtn" title="Leaderboard" aria-label="Leaderboard for this puzzle">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v4M8 20.5h8"/></svg>
    </button>`);
  $("#winMeta").insertAdjacentHTML("afterend", `<div class="meta" id="winBoard"></div>`);
  document.body.insertAdjacentHTML("beforeend", `
    <dialog id="acctDlg">
      <h2 id="acctTitle">Sign in</h2>
      <div id="acctBody"></div>
      <div class="dlg-actions"><button class="btn" id="acctClose">Close</button></div>
    </dialog>
    <dialog id="lbDlg" class="list">
      <h2 style="margin-bottom:4px">Leaderboard</h2>
      <div class="summary" id="lbWhat" style="margin-top:0"></div>
      <div class="chips" id="lbMode" style="margin-top:8px">
        <button class="chip on" data-m="clean">No hints</button><button class="chip" data-m="any">Hints allowed</button>
      </div>
      <ul class="board-list" id="lbList"></ul>
      <p class="note" id="lbNote"></p>
      <div class="dlg-actions"><button class="btn" id="lbClose">Close</button></div>
    </dialog>`);
  const acctDlg = $("#acctDlg"), lbDlg = $("#lbDlg");
  $("#acctClose").onclick = () => acctDlg.close();
  $("#lbClose").onclick = () => lbDlg.close();
  $("#icon-acct").onclick = () => { showAccount(); acctDlg.showModal(); };
  $("#lbBtn").onclick = () => openBoard(game.current);

  /* ---------- account dialog ---------- */
  let step = "email", resendAt = 0;
  function showAccount(msg = "") {
    const body = $("#acctBody"), err = msg ? `<p class="err-msg">${esc(msg)}</p>` : "";
    if (user && !nickname) step = "nick";
    else if (user) step = "in";
    else if (step === "nick" || step === "in") step = "email";
    if (step === "email") {
      $("#acctTitle").textContent = "Sign in";
      body.innerHTML = `
        <p class="acct-state">Save your puzzles online, play on any device, and get on the leaderboards.
          We'll email you an ${CODE_DIGITS}-digit code. No password needed.</p>
        <input id="emailInput" class="wide" type="email" autocomplete="email" placeholder="you@example.com" value="${esc(email)}" aria-label="Email address">
        ${err}
        <div class="acct-row"><button class="btn primary" id="sendCode">Email me a code</button></div>
        <p class="note">Other players only see your nickname, never your email. <a href="privacy.html" target="_blank" rel="noopener">Privacy</a></p>`;
      const go = () => sendCode($("#emailInput").value.trim());
      $("#sendCode").onclick = go;
      $("#emailInput").onkeydown = e => { if (e.key === "Enter") go(); };
      setTimeout(() => $("#emailInput").focus(), 50);
    } else if (step === "code") {
      $("#acctTitle").textContent = "Check your email";
      body.innerHTML = `
        <p class="acct-state">We sent an ${CODE_DIGITS}-digit code to <span class="acct-email">${esc(email)}</span>. It may take a minute, and may land in spam.</p>
        <input id="codeInput" class="wide" inputmode="numeric" autocomplete="one-time-code" maxlength="${CODE_DIGITS}" placeholder="${"•".repeat(CODE_DIGITS)}" aria-label="${CODE_DIGITS}-digit code">
        ${err}
        <div class="acct-row"><button class="btn primary" id="verifyCode">Sign in</button></div>
        <p class="note"><button class="link-btn" id="resend">Send a new code</button> · <button class="link-btn" id="otherEmail">Use a different email</button></p>`;
      const inp = $("#codeInput");
      const go = () => verifyCode(inp.value);
      inp.oninput = () => { inp.value = inp.value.replace(/\D/g, "").slice(0, CODE_DIGITS); if (inp.value.length === CODE_DIGITS) go(); };
      inp.onkeydown = e => { if (e.key === "Enter") go(); };
      $("#verifyCode").onclick = go;
      $("#resend").onclick = () => sendCode(email);
      $("#otherEmail").onclick = () => { step = "email"; showAccount(); };
      setTimeout(() => inp.focus(), 50);
    } else if (step === "nick") {
      $("#acctTitle").textContent = nickname ? "Change nickname" : "Pick a nickname";
      body.innerHTML = `
        <p class="acct-state">This is the name other players see on leaderboards.</p>
        <input id="nickInput" class="wide" maxlength="20" autocomplete="nickname" placeholder="e.g. MoonWalker" value="${esc(nickname || "")}" aria-label="Nickname">
        ${err}
        <p class="note">3–20 letters, numbers, spaces, dots, dashes or underscores.</p>
        <div class="acct-row"><button class="btn primary" id="saveNick">Save</button>
          ${nickname ? `<button class="btn" id="cancelNick">Cancel</button>` : ""}</div>`;
      const go = () => saveNick($("#nickInput").value.trim());
      $("#saveNick").onclick = go;
      $("#nickInput").onkeydown = e => { if (e.key === "Enter") go(); };
      if (nickname) $("#cancelNick").onclick = () => { step = "in"; showAccount(); };
      setTimeout(() => $("#nickInput").focus(), 50);
    } else {
      $("#acctTitle").textContent = nickname;
      body.innerHTML = `
        <p class="acct-state">Signed in as <span class="acct-email">${esc(user.email || "")}</span></p>
        <p class="note" id="syncState">${syncText()}</p>
        ${err}
        <div class="acct-row">
          <button class="btn" id="syncNow">Sync now</button>
          <button class="btn" id="renameBtn">Change nickname</button>
          <button class="btn" id="signOut">Sign out</button>
        </div>
        <div class="acct-danger">
          <button class="link-btn" id="delAcct">Delete my account</button>
          <p class="note" style="margin-top:4px">Removes your nickname, online progress and leaderboard times. Puzzles saved on this device stay here.</p>
        </div>`;
      $("#syncNow").onclick = () => fullSync(true);
      $("#renameBtn").onclick = () => { step = "nick"; showAccount(); };
      $("#signOut").onclick = signOut;
      $("#delAcct").onclick = deleteAccount;
    }
  }
  const busyBtn = (sel, on, label) => { const b = $(sel); if (b) { b.disabled = on; if (label) b.textContent = label; } };
  const syncText = () => syncing ? "Syncing…" : lastSync ? `Your puzzles are saved online · last synced ${lastSync.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Your puzzles are saved online.";
  const plainError = e => {
    const m = (e && (e.message || e.error_description || e.msg)) || String(e);
    if (/rate|too many|security purposes/i.test(m)) return "Too many tries. Please wait a minute and try again.";
    if (/expired|invalid|token/i.test(m)) return "That code didn't work. Check it, or ask for a new one.";
    if (/fetch|network|load failed/i.test(m)) return "Can't reach the server. Check your connection.";
    return m;
  };

  async function sendCode(addr) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) return showAccount("Please enter a valid email address.");
    if (Date.now() < resendAt) return showAccount(`Please wait ${Math.ceil((resendAt - Date.now()) / 1000)} seconds before asking for another code.`);
    email = addr;
    busyBtn("#sendCode", true, "Sending…");
    const { error } = await sb.auth.signInWithOtp({ email: addr, options: { shouldCreateUser: true } });
    if (error) { busyBtn("#sendCode", false, "Email me a code"); return showAccount(plainError(error)); }
    resendAt = Date.now() + 60000;
    step = "code"; showAccount();
    game.toast("Code sent — check your email");
  }
  async function verifyCode(code) {
    code = String(code).replace(/\D/g, "");
    if (code.length !== CODE_DIGITS) return showAccount(`The code has ${CODE_DIGITS} digits.`);
    busyBtn("#verifyCode", true, "Checking…");
    const { data, error } = await sb.auth.verifyOtp({ email, token: code, type: "email" });
    if (error || !data.session) { busyBtn("#verifyCode", false, "Sign in"); return showAccount(plainError(error || "That code didn't work.")); }
    await signedIn(data.session.user);
  }
  async function saveNick(name) {
    if (!NICK_RE.test(name)) return showAccount("Use 3–20 letters, numbers, spaces, dots, dashes or underscores, not starting or ending with a space.");
    busyBtn("#saveNick", true, "Saving…");
    const { error } = nickname
      ? await sb.from("profiles").update({ nickname: name }).eq("id", user.id)
      : await sb.from("profiles").insert({ id: user.id, nickname: name });
    if (error) {
      busyBtn("#saveNick", false, "Save");
      return showAccount(error.code === "23505" ? `“${name}” is taken. Try another.` : plainError(error));
    }
    const first = !nickname;
    nickname = name; step = "in"; refreshIcon(); showAccount();
    game.toast(first ? `Welcome, ${name}!` : "Nickname changed");
    if (first) fullSync();
  }
  async function signOut() {
    await flush();
    await sb.auth.signOut();
    user = null; nickname = null; step = "email"; refreshIcon(); showAccount();
    game.toast("Signed out — your puzzles stay on this device");
  }
  async function deleteAccount() {
    if (!confirm("Delete your account? Your nickname, online progress and leaderboard times will be removed for good. Puzzles saved on this device stay here.")) return;
    const { error } = await sb.rpc("delete_my_account");
    if (error) return showAccount(plainError(error));
    await sb.auth.signOut().catch(() => {});
    user = null; nickname = null; step = "email"; refreshIcon(); showAccount();
    game.toast("Your account was deleted");
  }

  /* ---------- signed-in state ---------- */
  function refreshIcon() {
    const b = $("#icon-acct");
    b.classList.toggle("on", !!(user && nickname));
    b.title = user && nickname ? `Signed in as ${nickname}` : "Sign in";
  }
  async function signedIn(u) {
    user = u;
    const { data } = await sb.from("profiles").select("nickname").eq("id", u.id).maybeSingle();
    nickname = data ? data.nickname : null;
    refreshIcon();
    if (acctDlg.open) showAccount();
    if (nickname) fullSync();
  }
  sb.auth.getSession().then(({ data }) => { if (data && data.session) signedIn(data.session.user); });
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") { user = null; nickname = null; refreshIcon(); }
  });

  /* ---------- sync ----------
     Each opened puzzle is one row in "progress". On sign-in the cloud copy and this device's copy
     are merged (best times kept, newest progress wins) and anything newer here is uploaded.
     Later changes upload within a few seconds (the game saves every few seconds while you play,
     so this must not wait for a quiet moment), and right away when you solve a puzzle. */
  const pending = new Set();
  let flushTimer = 0;
  const row = r => ({ user_id: user.id, id: r.id, data: r, updated_at: new Date(r.updatedAt || Date.now()).toISOString() });
  const scoreRow = (r, time, hints) => ({ user_id: user.id, code: r.code, size: r.size, level: r.level, num: r.num,
    best_time: Math.max(2, time), best_hints: hints, clean_time: hints ? null : Math.max(2, time) });
  async function upsertChunks(table, rows, onConflict) {
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb.from(table).upsert(rows.slice(i, i + 200), { onConflict });
      if (error) throw error;
    }
  }
  async function fullSync(manual) {
    if (!user || !nickname || syncing) return;
    syncing = true; if (acctDlg.open && step === "in") $("#syncState").textContent = syncText();
    try {
      const all = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from("progress").select("id,data").range(from, from + 999);
        if (error) throw error;
        all.push(...data);
        if (data.length < 1000) break;
      }
      const cloud = new Map(all.map(x => [x.id, JSON.stringify(x.data)]));
      game.merge(all.map(x => x.data));
      const local = Object.values(game.records);
      await upsertChunks("progress", local.filter(r => cloud.get(r.id) !== JSON.stringify(r)).map(row), "user_id,id");
      // Puzzles solved before signing in (or on another device) go on the leaderboards too.
      await upsertChunks("scores", local.filter(r => r.best != null && r.code).map(r => scoreRow(r, r.best, r.hints || 0)), "code,user_id");
      lastSync = new Date();
      if (manual) game.toast("Synced");
    } catch (e) {
      console.warn("Sync failed:", e);
      if (manual) game.toast("Couldn't sync — try again later");
    } finally {
      syncing = false;
      if (acctDlg.open && step === "in") $("#syncState").textContent = syncText();
    }
  }
  async function flush() {
    clearTimeout(flushTimer); flushTimer = 0;
    if (!user || !nickname || !pending.size) return;
    const rows = [...pending].map(id => game.records[id]).filter(Boolean).map(row);
    pending.clear();
    try { await upsertChunks("progress", rows, "user_id,id"); lastSync = new Date(); }
    catch (e) { rows.forEach(r => pending.add(r.id)); console.warn("Upload failed:", e); }
  }
  game.onSave(r => {
    if (!user || !nickname) return;
    pending.add(r.id);
    if (!flushTimer) flushTimer = setTimeout(flush, 8000);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  window.addEventListener("online", () => { flush(); });

  /* ---------- leaderboards ---------- */
  game.onWin(async ({ record, time, hints }) => {
    const box = $("#winBoard");
    if (!user || !nickname) {
      box.innerHTML = `<button class="link-btn" id="winSignIn">${user ? "Pick a nickname" : "Sign in"} to post your time</button> · <button class="link-btn" id="winLb">Leaderboard</button>`;
      $("#winSignIn").onclick = () => { $("#winDlg").close(); showAccount(); acctDlg.showModal(); };
      $("#winLb").onclick = () => openBoard(record);
      return;
    }
    box.textContent = "Posting your time…";
    try {
      pending.add(record.id); await flush();
      const { error } = await sb.from("scores").upsert(scoreRow(record, time, hints), { onConflict: "code,user_id" });
      if (error) throw error;
      const mode = hints ? "any" : "clean";
      const { rank, total } = await myRank(record.code, mode);
      box.innerHTML = `${rank ? `#${rank} of ${total} ${mode === "clean" ? "without hints" : "on this puzzle"}` : "Time posted"} · <button class="link-btn" id="winLb">Leaderboard</button>`;
      $("#winLb").onclick = () => openBoard(record, mode);
    } catch (e) {
      console.warn("Posting score failed:", e);
      box.innerHTML = `Couldn't post your time · <button class="link-btn" id="winLb">Leaderboard</button>`;
      $("#winLb").onclick = () => openBoard(record);
    }
  });
  const timeCol = mode => mode === "clean" ? "clean_time" : "best_time";
  async function myRank(code, mode) {
    const col = timeCol(mode);
    const mine = await sb.from("scores").select(col).eq("code", code).eq("user_id", user.id).maybeSingle();
    let q = sb.from("scores").select("user_id", { count: "exact", head: true }).eq("code", code);
    if (mode === "clean") q = q.not("clean_time", "is", null);
    const all = await q;
    if (!mine.data || mine.data[col] == null) return { rank: 0, total: all.count || 0 };
    const better = await sb.from("scores").select("user_id", { count: "exact", head: true }).eq("code", code).lt(col, mine.data[col]);
    return { rank: (better.count || 0) + 1, total: all.count || 0 };
  }
  let lbRecord = null, lbMode = "clean";
  document.querySelectorAll("#lbMode .chip").forEach(c => c.onclick = () => { lbMode = c.dataset.m; renderBoard(); });
  function openBoard(record, mode) {
    if (!record) return;
    lbRecord = record; if (mode) lbMode = mode;
    $("#lbWhat").textContent = game.labelOf(record.size, record.level, record.num);
    if (!lbDlg.open) lbDlg.showModal();
    renderBoard();
  }
  async function renderBoard() {
    document.querySelectorAll("#lbMode .chip").forEach(c => c.classList.toggle("on", c.dataset.m === lbMode));
    const list = $("#lbList"), note = $("#lbNote"), col = timeCol(lbMode), rec = lbRecord;
    list.innerHTML = `<li class="gap">Loading…</li>`; note.textContent = "";
    let q = sb.from("scores").select(`user_id,best_time,best_hints,clean_time,profiles(nickname)`, { count: "exact" }).eq("code", rec.code);
    if (lbMode === "clean") q = q.not("clean_time", "is", null);
    const { data, error, count } = await q.order(col, { ascending: true }).order("updated_at", { ascending: true }).limit(20);
    if (rec !== lbRecord) return;   // switched puzzle meanwhile
    if (error) { list.innerHTML = `<li class="gap">Couldn't load the leaderboard.</li>`; return; }
    const line = (rk, s) => `<li class="${user && s.user_id === user.id ? "me" : ""}"><span class="rk">${rk}</span>
      <span>${esc(s.profiles ? s.profiles.nickname : "?")}${lbMode === "any" && s.best_hints ? ` <span class="h">${s.best_hints} hint${s.best_hints > 1 ? "s" : ""}</span>` : ""}</span>
      <span class="tm">${game.fmt(s[col])}</span></li>`;
    let html = data.map((s, k) => line(k + 1, s)).join("");
    if (user && !data.some(s => s.user_id === user.id)) {
      const { rank } = await myRank(rec.code, lbMode);
      if (rank) {
        const mine = await sb.from("scores").select(`user_id,best_time,best_hints,clean_time,profiles(nickname)`).eq("code", rec.code).eq("user_id", user.id).maybeSingle();
        if (mine.data) html += `<li class="gap">…</li>` + line(rank, mine.data);
      }
    }
    list.innerHTML = html || `<li class="gap">No ${lbMode === "clean" ? "hint-free " : ""}solves yet. Be the first!</li>`;
    note.textContent = !user ? "Sign in to post your times." :
      !nickname ? "Pick a nickname to post your times." :
      `${count || 0} player${count === 1 ? "" : "s"} ${lbMode === "clean" ? "solved it without hints" : "solved it"}.`;
  }

  refreshIcon();
}
