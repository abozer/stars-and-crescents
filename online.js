/* Stars & Crescents: nicknames and leaderboards (optional).
   No sign-in: the first time a player picks a nickname, this browser quietly gets an anonymous
   account, which owns the nickname and the times posted under it. Each puzzle has a leaderboard.
   Uses Supabase (https://supabase.com). Setup steps: ONLINE-SETUP.md.
   Until the two values below are filled in, this file does nothing and the game stays offline. */

const SUPABASE_URL = "";   // Project URL, e.g. "https://abcdefghijklmnop.supabase.co"
const SUPABASE_KEY = "";   // Publishable ("anon public") key. It is meant to be public; the database rules protect the data.

const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";
const NICK_RE = /^[A-Za-z0-9_.-]([A-Za-z0-9_. -]{1,18})[A-Za-z0-9_.-]$/;
const POSTED = "solluna-v2-posted";   // which solve times this browser has already posted

if (window.__SC_TEST__) window.__scOnlineStart = main;            // tests start it with a stand-in server
else if (SUPABASE_URL && SUPABASE_KEY && window.StarsCrescents)
  import(SUPABASE_JS).then(m => main(m.createClient)).catch(e => console.warn("Leaderboards unavailable:", e));

function main(createClient) {
  const game = window.StarsCrescents;
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, storageKey: "solluna-v2-auth" } });
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let user = null, nickname = null, editing = false;

  /* ---------- page parts ---------- */
  document.head.insertAdjacentHTML("beforeend", `<style>
    .link-btn{border:0;background:none;padding:0;color:var(--muted);text-decoration:underline;cursor:pointer;font:inherit;font-size:13px}
    .err-msg{color:var(--err);font-size:13.5px;margin:8px 0 0}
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
  </style>`);

  $("#listBtn").insertAdjacentHTML("beforebegin", `
    <button class="icon-btn" id="icon-acct" title="Nickname" aria-label="Nickname">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/></svg>
    </button>`);
  $("#pnum").insertAdjacentHTML("afterend", `
    <button class="icon-btn sm" id="lbBtn" title="Leaderboard" aria-label="Leaderboard for this puzzle">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v4M8 20.5h8"/></svg>
    </button>`);
  $("#winMeta").insertAdjacentHTML("afterend", `<div class="meta" id="winBoard"></div>`);
  document.body.insertAdjacentHTML("beforeend", `
    <dialog id="acctDlg">
      <h2 id="acctTitle">Nickname</h2>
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
  $("#icon-acct").onclick = openAccount;
  $("#lbBtn").onclick = () => openBoard(game.current);
  function openAccount() { editing = false; showAccount(); acctDlg.showModal(); }

  /* ---------- nickname dialog ---------- */
  function showAccount(msg = "") {
    const body = $("#acctBody"), err = msg ? `<p class="err-msg">${esc(msg)}</p>` : "";
    if (!nickname || editing) {
      $("#acctTitle").textContent = nickname ? "Change nickname" : "Pick a nickname";
      body.innerHTML = `
        <p>${nickname ? "Your times will show under the new name." : "Pick a name to put your times on the leaderboards and compare them with other players."}</p>
        <input id="nickInput" class="wide" maxlength="20" autocomplete="nickname" placeholder="e.g. MoonWalker" value="${esc(nickname || "")}" aria-label="Nickname">
        ${err}
        <p class="note">3–20 letters, numbers, spaces, dots, dashes or underscores. Your nickname belongs to this browser: on another device you'd pick a new one. <a href="privacy.html" target="_blank" rel="noopener">Privacy</a></p>
        <div class="acct-row"><button class="btn primary" id="saveNick">Save</button>
          ${nickname ? `<button class="btn" id="cancelNick">Cancel</button>` : ""}</div>`;
      const go = () => saveNick($("#nickInput").value.trim());
      $("#saveNick").onclick = go;
      $("#nickInput").onkeydown = e => { if (e.key === "Enter") go(); };
      if (nickname) $("#cancelNick").onclick = () => { editing = false; showAccount(); };
      setTimeout(() => $("#nickInput")?.focus(), 50);
    } else {
      $("#acctTitle").textContent = nickname;
      body.innerHTML = `
        <p>Your times go on the leaderboards under this name. Find them with the trophy next to the puzzle name.</p>
        ${err}
        <div class="acct-row"><button class="btn" id="renameBtn">Change nickname</button></div>
        <div class="acct-danger">
          <button class="link-btn" id="delAcct">Remove my nickname and times</button>
          <p class="note" style="margin-top:4px">Takes your name and times off all leaderboards. Your puzzles on this device stay.</p>
        </div>`;
      $("#renameBtn").onclick = () => { editing = true; showAccount(); };
      $("#delAcct").onclick = removeMe;
    }
  }
  const plainError = e => {
    const m = (e && (e.message || e.error_description || e.msg)) || String(e);
    if (/anonymous/i.test(m)) return "Leaderboards aren't switched on yet.";
    if (/rate|too many|security purposes/i.test(m)) return "Too many tries. Please wait a minute and try again.";
    if (/fetch|network|load failed/i.test(m)) return "Can't reach the server. Check your connection.";
    return m;
  };
  async function ensureUser() {
    if (user) return user;
    const { data, error } = await sb.auth.signInAnonymously();
    if (error) throw error;
    return (user = data.user);
  }
  async function saveNick(name) {
    if (!NICK_RE.test(name)) return showAccount("Use 3–20 letters, numbers, spaces, dots, dashes or underscores, not starting or ending with a space.");
    if (name === nickname) { editing = false; return showAccount(); }
    const b = $("#saveNick"); b.disabled = true; b.textContent = "Saving…";
    try {
      await ensureUser();
      const { error } = nickname
        ? await sb.from("profiles").update({ nickname: name }).eq("id", user.id)
        : await sb.from("profiles").insert({ id: user.id, nickname: name });
      if (error) throw error;
    } catch (e) {
      return showAccount(e.code === "23505" ? `“${name}” is taken. Try another.` : plainError(e));
    }
    const first = !nickname;
    nickname = name; editing = false; refreshIcon(); showAccount();
    game.toast(first ? `Welcome, ${name}!` : "Nickname changed");
    if (first) postEarlierSolves();
  }
  async function removeMe() {
    if (!confirm("Remove your nickname and all your times from the leaderboards? This can't be undone. Your puzzles on this device stay.")) return;
    const { error } = await sb.rpc("delete_my_account");
    if (error) return showAccount(plainError(error));
    await sb.auth.signOut().catch(() => {});
    localStorage.removeItem(POSTED); posted = {};
    user = null; nickname = null; refreshIcon(); showAccount();
    game.toast("Your nickname and times were removed");
  }
  function refreshIcon() {
    const b = $("#icon-acct");
    b.classList.toggle("on", !!nickname);
    b.title = nickname ? `Playing as ${nickname}` : "Pick a nickname";
  }
  sb.auth.getSession().then(async ({ data }) => {
    if (!data || !data.session) return;
    user = data.session.user;
    const { data: p } = await sb.from("profiles").select("nickname").eq("id", user.id).maybeSingle();
    nickname = p ? p.nickname : null;
    refreshIcon();
    if (acctDlg.open) showAccount();
    if (nickname) postEarlierSolves();
  });

  /* ---------- posting times ----------
     A time is posted when you solve a puzzle. Puzzles solved before you picked a nickname,
     or while offline, are posted the next time the page loads. The database keeps only your best. */
  let posted = {};
  try { posted = JSON.parse(localStorage.getItem(POSTED)) || {}; } catch {}
  const markPosted = (code, time) => { posted[code] = Math.min(posted[code] ?? Infinity, time); localStorage.setItem(POSTED, JSON.stringify(posted)); };
  const scoreRow = (r, time, hints) => ({ user_id: user.id, code: r.code, size: r.size, level: r.level, num: r.num,
    best_time: Math.max(2, time), best_hints: hints, clean_time: hints ? null : Math.max(2, time) });
  async function postEarlierSolves() {
    const todo = Object.values(game.records).filter(r => r.best != null && r.code && !(posted[r.code] <= r.best));
    for (let i = 0; i < todo.length; i += 200) {
      const chunk = todo.slice(i, i + 200);
      const { error } = await sb.from("scores").upsert(chunk.map(r => scoreRow(r, r.best, r.hints || 0)), { onConflict: "code,user_id" });
      if (error) { console.warn("Posting earlier times failed:", error); return; }
      chunk.forEach(r => markPosted(r.code, r.best));
    }
  }
  game.onWin(async ({ record, time, hints }) => {
    const box = $("#winBoard");
    if (!nickname) {
      box.innerHTML = `<button class="link-btn" id="winNick">Pick a nickname to post your time</button> · <button class="link-btn" id="winLb">Leaderboard</button>`;
      $("#winNick").onclick = () => { $("#winDlg").close(); openAccount(); };
      $("#winLb").onclick = () => openBoard(record);
      return;
    }
    box.textContent = "Posting your time…";
    try {
      const { error } = await sb.from("scores").upsert(scoreRow(record, time, hints), { onConflict: "code,user_id" });
      if (error) throw error;
      markPosted(record.code, time);
      const mode = hints ? "any" : "clean";
      const { rank, total } = await myRank(record.code, mode);
      box.innerHTML = `${rank ? `#${rank} of ${total} ${mode === "clean" ? "without hints" : "on this puzzle"}` : "Time posted"} · <button class="link-btn" id="winLb">Leaderboard</button>`;
      $("#winLb").onclick = () => openBoard(record, mode);
    } catch (e) {
      console.warn("Posting score failed:", e);
      box.innerHTML = `Couldn't post your time, it will be tried again later · <button class="link-btn" id="winLb">Leaderboard</button>`;
      $("#winLb").onclick = () => openBoard(record);
    }
  });

  /* ---------- leaderboards ---------- */
  const timeCol = mode => mode === "clean" ? "clean_time" : "best_time";
  async function myRank(code, mode) {
    const col = timeCol(mode);
    let q = sb.from("scores").select("user_id", { count: "exact", head: true }).eq("code", code);
    if (mode === "clean") q = q.not("clean_time", "is", null);
    const all = await q;
    if (!user) return { rank: 0, total: all.count || 0 };
    const mine = await sb.from("scores").select(col).eq("code", code).eq("user_id", user.id).maybeSingle();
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
    const cols = "user_id,best_time,best_hints,clean_time,profiles(nickname)";
    let q = sb.from("scores").select(cols, { count: "exact" }).eq("code", rec.code);
    if (lbMode === "clean") q = q.not("clean_time", "is", null);
    const { data, error, count } = await q.order(col, { ascending: true }).order("updated_at", { ascending: true }).limit(20);
    if (rec !== lbRecord) return;   // switched puzzle meanwhile
    if (error) { list.innerHTML = `<li class="gap">Couldn't load the leaderboard.</li>`; return; }
    const line = (rk, s) => `<li class="${user && s.user_id === user.id ? "me" : ""}"><span class="rk">${rk}</span>
      <span>${esc(s.profiles ? s.profiles.nickname : "?")}${lbMode === "any" && s.best_hints ? ` <span class="h">${s.best_hints} hint${s.best_hints > 1 ? "s" : ""}</span>` : ""}</span>
      <span class="tm">${game.fmt(s[col])}</span></li>`;
    let html = data.map((s, k) => line(k + 1, s)).join("");
    if (user && nickname && !data.some(s => s.user_id === user.id)) {
      const { rank } = await myRank(rec.code, lbMode);
      if (rank) {
        const mine = await sb.from("scores").select(cols).eq("code", rec.code).eq("user_id", user.id).maybeSingle();
        if (mine.data) html += `<li class="gap">…</li>` + line(rank, mine.data);
      }
    }
    list.innerHTML = html || `<li class="gap">No ${lbMode === "clean" ? "hint-free " : ""}solves yet. Be the first!</li>`;
    note.innerHTML = nickname
      ? `${count || 0} player${count === 1 ? "" : "s"} ${lbMode === "clean" ? "solved it without hints" : "solved it"}.`
      : `<button class="link-btn" id="lbNick">Pick a nickname</button> to post your times.`;
    if (!nickname) $("#lbNick").onclick = () => { lbDlg.close(); openAccount(); };
  }

  refreshIcon();
}
