/* Game Night client: one file for the host screen (TV) and the phones. */
(() => {
  "use strict";

  // ---------- tiny helpers ----------
  const $app = document.getElementById("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  };
  let toastTimer;
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }
  const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch {} };

  // ---------- routing ----------
  function parseRoute() {
    const p = location.pathname.replace(/\/+$/, "");
    let m;
    if ((m = p.match(/^\/host\/([A-Za-z]{4})$/))) return { kind: "host", code: m[1].toUpperCase() };
    if ((m = p.match(/^\/(?:join\/)?([A-Za-z]{4})$/))) return { kind: "player", code: m[1].toUpperCase() };
    return { kind: "landing" };
  }
  let route = parseRoute();
  function go(path) { history.pushState(null, "", path); route = parseRoute(); boot(); }
  window.addEventListener("popstate", () => { route = parseRoute(); boot(); });

  // ---------- local UI state ----------
  const ui = {
    joinAvatar: null,
    pickedGame: "namegame",
    opts: null, // pending game options on the host lobby
    modal: null, // {pid}
    fatal: null,
  };

  // ---------- connection ----------
  let sock = null, S = null, offset = 0, retry = 0, retryTimer = null, pingTimer = null, wantOpen = false;
  let connectParams = null;

  function connect(params) {
    connectParams = params;
    wantOpen = true;
    open();
  }
  function open() {
    clearTimeout(retryTimer);
    if (sock && sock.readyState <= 1) return;
    const q = new URLSearchParams(connectParams.q).toString();
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws/${connectParams.code}?${q}`);
    sock = ws;
    ws.onopen = () => { retry = 0; render(); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "welcome") {
        store.set(`fg:player:${connectParams.code}`, { pid: m.pid, token: m.token });
        connectParams.q = { role: "player", token: m.token }; // future reconnects use the token
      } else if (m.t === "state") {
        offset = m.now - Date.now();
        const prev = S; S = m;
        onState(prev, m);
        render();
      } else if (m.t === "error") {
        toast(m.msg); buzz(80);
      } else if (m.t === "fatal") {
        handleFatal(m.code, m.msg);
      }
    };
    ws.onclose = (ev) => {
      if (sock !== ws) return;
      sock = null;
      if (ev.code >= 4000 && ev.code < 4100) { handleFatal(ev.code, ev.reason); return; }
      if (wantOpen) { const d = Math.min(8000, 400 * 2 ** retry++); retryTimer = setTimeout(open, d); }
      render();
    };
    clearInterval(pingTimer);
    pingTimer = setInterval(() => { if (sock?.readyState === 1) sock.send('{"t":"ping"}'); }, 20000);
  }
  function handleFatal(code, msg) {
    wantOpen = false;
    if (code === 4010 || code === 4003) store.del(`fg:player:${route.code}`);
    if (code === 4003) msg = "You were removed from the room.";
    if (code === 4010 && route.kind === "player") { S = null; ui.fatal = null; render(); return; } // show join form
    ui.fatal = msg || "Disconnected";
    render();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      if (wantOpen && (!sock || sock.readyState > 1)) { retry = 0; open(); }
      wake();
    }
  });
  window.addEventListener("online", () => { if (wantOpen) { retry = 0; open(); } });

  function send(a, extra = {}, scope = "room") {
    if (!sock || sock.readyState !== 1) { toast("Reconnecting…"); return; }
    sock.send(JSON.stringify({ t: "act", scope, a, ...extra }));
  }
  const gsend = (a, extra) => send(a, extra, "game");
  const serverNow = () => Date.now() + offset;

  // keep screens awake during play
  let lock = null;
  async function wake() {
    try { if ("wakeLock" in navigator && !lock && document.visibilityState === "visible") { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => (lock = null)); } } catch {}
  }

  // ---------- sounds (host screen) ----------
  let actx = null;
  function beep(freq = 660, dur = 0.12, type = "sine", vol = 0.25) {
    if (route.kind !== "host") return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.value = freq; g.gain.value = vol;
      o.connect(g); g.connect(actx.destination);
      const t = actx.currentTime;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.start(t); o.stop(t + dur);
    } catch {}
  }
  document.addEventListener("pointerdown", () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch {} }, { passive: true });

  function onState(prev, s) {
    const g = s.game, pg = prev?.game;
    if (!g || !pg) return;
    if (g.turnGotCount > (pg.turnGotCount ?? 0) && g.phase === "turn") { beep(880, 0.1); beep(1320, 0.15); }
    if (pg.phase === "turn" && g.phase !== "turn") { beep(180, 0.6, "sawtooth", 0.3); buzz([200, 100, 200]); }
    if (g.phase === "turn" && pg.phase !== "turn") buzz(60);
    if (s.me && g.giver === s.me.id && pg.giver !== s.me.id && g.phase === "ready") buzz([100, 60, 100, 60, 300]);
  }

  // ---------- timers ----------
  let lastSecond = null;
  setInterval(() => {
    document.querySelectorAll("[data-deadline]").forEach((el) => {
      const dl = Number(el.dataset.deadline), total = Number(el.dataset.total || 0);
      const left = Math.max(0, dl - serverNow());
      const secs = Math.ceil(left / 1000);
      if (el.classList.contains("bar")) {
        el.firstElementChild.style.width = total ? `${(100 * left) / total}%` : "0%";
      } else {
        el.textContent = String(secs);
        el.classList.toggle("low", secs <= 5);
        if (el.dataset.sound && secs !== lastSecond && secs <= 5 && secs > 0) beep(520, 0.08, "square", 0.15);
        if (el.dataset.sound) lastSecond = secs;
      }
    });
  }, 200);

  // ---------- render plumbing ----------
  function render() {
    // keep typing intact across re-renders
    const ae = document.activeElement;
    const keep = {};
    document.querySelectorAll("input[id]").forEach((i) => (keep[i.id] = i.value));
    const focusId = ae && ae.id ? ae.id : null;
    const sel = focusId && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;

    document.body.classList.toggle("host", route.kind === "host");
    $app.innerHTML = view();
    for (const [id, v] of Object.entries(keep)) { const el = document.getElementById(id); if (el && !el.dataset.reset) el.value = v; }
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (sel) try { el.setSelectionRange(...sel); } catch {} } }
    document.querySelectorAll("[data-autofocus]").forEach((el) => { if (!focusId) el.focus(); });
  }

  function view() {
    if (ui.fatal) return fatalView();
    let out;
    if (route.kind === "landing") out = landingView();
    else if (route.kind === "host") out = S ? hostView() : connectingView();
    else out = S ? playerView() : (connectParams ? connectingView() : joinView());
    const offline = connectParams && wantOpen && (!sock || sock.readyState !== 1) && S;
    return out + (offline ? `<div class="conn">Reconnecting…</div>` : "") + modalView();
  }

  const connectingView = () => `<div class="screen center"><div class="big-emoji">🎩</div><div class="sub">Connecting…</div></div>`;
  const fatalView = () => `<div class="screen center"><div class="big-emoji">😕</div><h2>${esc(ui.fatal)}</h2>
    <button class="btn" data-act="home">🏠 Start over</button></div>`;

  // ---------- landing ----------
  function landingView() {
    return `<div class="screen center">
      <div class="huge-emoji">🎩</div>
      <h1 class="title">Game Night</h1>
      <div class="sub">Games for the whole family. One screen, everyone's phone.</div>
      <div class="landing-actions" style="width:100%;max-width:420px">
        <form data-form="joincode" class="panel" style="display:grid;gap:12px">
          <div class="sub">📱 Join a game</div>
          <input id="code" class="input code-input" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false">
          <button class="btn yes block" type="submit">Join!</button>
        </form>
        <button class="btn ghost block" data-act="create">📺 Host on this screen</button>
      </div>
    </div>`;
  }

  // ---------- join ----------
  function joinView() {
    const avs = ["🦊","🐼","🐯","🐸","🐵","🐨","🦁","🐷","🐙","🦄","🐲","🐳","🦖","🐝","🦉","🐧","🐰","🐮","🦋","🐢","🦀","🐬","🦩","🦔","🐱","🐶","🐻","🐹","🐺","🦒","🦓","🐘"];
    if (!ui.joinAvatar) ui.joinAvatar = avs[Math.floor(Math.random() * avs.length)];
    return `<form class="screen" data-form="join">
      <div class="row"><div class="big-emoji" style="font-size:72px">${ui.joinAvatar}</div><div><div class="sub">Joining room</div><div class="title">${esc(route.code)}</div></div></div>
      <input id="name" class="input" maxlength="16" placeholder="Your name" autocomplete="nickname" enterkeyhint="go">
      <div class="sub">Pick your animal</div>
      <div class="avatars">${avs.map((a) => `<button type="button" data-act="avatar" data-v="${a}" class="${a === ui.joinAvatar ? "on" : ""}">${a}</button>`).join("")}</div>
      <div class="sticky-bottom"><button class="btn yes block" type="submit">Join! 🎉</button></div>
    </form>`;
  }

  // ---------- shared bits ----------
  const team = (i) => S.room.teams[i] || { name: "?", emoji: "❔", color: "#777" };
  const player = (id) => S.room.players.find((p) => p.id === id);
  const tstyle = (i) => (i == null ? "" : `style="--team:${team(i).color}"`);
  const chip = (p, extra = "") => `<span class="chip ${p.connected ? "" : "off"} ${extra}"><span class="av">${p.avatar}</span>${esc(p.name)}${p.vip ? " ⭐" : ""}</span>`;
  const timerEl = (g, cls = "", sound = false) =>
    g.pausedLeft != null ? `<span class="timer ${cls}">⏸ ${Math.ceil(g.pausedLeft / 1000)}</span>`
      : g.deadline ? `<span class="timer ${cls}" data-deadline="${g.deadline}" ${sound ? 'data-sound="1"' : ""}>${Math.ceil(Math.max(0, g.deadline - serverNow()) / 1000)}</span>` : "";
  const barEl = (g) => g.deadline ? `<div class="bar" data-deadline="${g.deadline}" data-total="${g.turnMs}"><i></i></div>` : "";
  const ruleEl = (g, big = false) => { const r = g.rounds[g.round]; return `<div class="rule" ${big ? 'style="font-size:40px"' : ""}><span class="e" ${big ? 'style="font-size:72px"' : ""}>${r.emoji}</span><span>Round ${g.round + 1}: ${esc(r.name)}<br><small class="muted">${esc(r.rule)}</small></span></div>`; };

  // ---------- host screen ----------
  function hostView() {
    const r = S.room;
    const top = `<div class="host-top">
      <div class="brand">🎩 Game Night</div>
      <div class="roomcode">Join at <b>${esc(location.host)}</b> &nbsp;code <b>${esc(r.code)}</b></div>
    </div>`;
    let main = "", controls = "";
    if (!r.gameId) { main = hostLobby(); controls = ""; }
    else if (r.gameId === "namegame") { [main, controls] = hostNameGame(S.game); }
    return `<div class="host-screen">${top}<div class="host-main">${main}</div>
      <div class="host-controls">${controls}${r.gameId ? `<button class="btn ghost small" data-act="endGame">🚪 Quit game</button>` : ""}</div></div>`;
  }

  function qrSvg(text) {
    if (!window.qrcode) return "";
    const q = window.qrcode(0, "M"); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }

  function hostLobby() {
    const r = S.room;
    const url = `${location.origin}/${r.code}`;
    const games = r.games;
    const g = games.find((x) => x.id === ui.pickedGame) || games[0];
    if (!ui.opts || ui.opts._for !== g.id) ui.opts = { ...g.defaultOpts, _for: g.id };
    const o = ui.opts;
    const seg = (key, vals, fmt = (v) => v) => `<span class="seg">${vals.map((v) => `<button data-act="opt" data-k="${key}" data-v="${v}" class="${o[key] === v ? "on" : ""}">${fmt(v)}</button>`).join("")}</span>`;
    const soon = [["🎭", "Charades"], ["🤔", "Guess Who I Am"], ["🏠", "Who Said It?"], ["🐺", "Moonlight Village"]];
    const teamCols = r.teams.map((t, i) => {
      const ps = r.players.filter((p) => p.team === i);
      return `<div class="teamcol" style="--team:${t.color}"><h3>${t.emoji} ${esc(t.name)} <span class="muted" style="font-size:20px">${ps.length}</span></h3>
        <div class="chips">${ps.map((p) => `<button class="chip ${p.connected ? "" : "off"}" data-act="pmenu" data-pid="${p.id}"><span class="av">${p.avatar}</span>${esc(p.name)}${p.vip ? " ⭐" : ""}</button>`).join("") || `<span class="muted">Nobody yet</span>`}</div></div>`;
    }).join("");
    return `<div class="host-lobby">
      <div class="joinbox">
        <div class="url">Scan or go to<br><b>${esc(location.host)}</b></div>
        ${qrSvg(url)}
        <div class="code">${esc(r.code)}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:20px">
        <div class="row wrap"><h2 class="grow">${r.players.length ? `${r.players.length} player${r.players.length === 1 ? "" : "s"}` : "Waiting for players…"}</h2>
          <span class="opt">Teams ${`<span class="seg">${[2, 3, 4].map((n) => `<button data-act="teams" data-v="${n}" class="${r.teamCount === n ? "on" : ""}">${n}</button>`).join("")}</span>`}</span>
          <button class="btn ghost small" data-act="shuffle">🔀 Shuffle</button></div>
        <div class="teams" style="--n:${r.teamCount}">${teamCols}</div>
        <div class="muted" style="font-size:18px">Tap a player to move them, make them the ⭐ helper (runs the game from their phone), or remove them.</div>
        <div class="games">
          ${games.map((x) => `<button class="gamecard ${x.id === g.id ? "on" : ""}" data-act="pick" data-v="${x.id}"><span class="ge">${x.emoji}</span><span class="gt">${esc(x.title)}</span><span class="gb">${esc(x.blurb)}</span></button>`).join("")}
        </div>
        <div class="muted" style="font-size:18px">Coming soon: ${soon.map(([e, t]) => `${e} ${t}`).join(" · ")}</div>
        ${g.id === "namegame" ? `<div class="panel opts">
          <span class="opt">Names each ${seg("namesPerPlayer", [1, 2, 3, 4, 5])}</span>
          <span class="opt">Seconds ${seg("turnSeconds", [30, 45, 60, 90])}</span>
          <span class="opt">Skips ${seg("skips", [true, false], (v) => (v ? "Yes" : "No"))}</span>
          <span class="opt">Picture cards only ${seg("pictureOnly", [false, true], (v) => (v ? "Yes" : "No"))}</span>
          <span class="muted" style="font-size:18px;width:100%">Picture cards only: no typing, the hat is filled with picture cards. Great with little kids.</span>
        </div>` : ""}
        <button class="btn yes" style="min-height:96px;font-size:40px" data-act="start" ${r.players.length < 2 ? "disabled" : ""}>▶ Start ${esc(g.title)}</button>
      </div>
    </div>`;
  }

  function scoreboard(g, highlightTurn = true) {
    return `<div class="scoreboard">${S.room.teams.map((t, i) => `<div class="score ${highlightTurn && g.teamTurn === i ? "turn" : ""}" style="--team:${t.color}"><div class="t">${t.emoji} ${esc(t.name)}</div><div class="n">${g.totals[i] ?? 0}</div></div>`).join("")}</div>`;
  }

  function hostNameGame(g) {
    const giver = player(g.giver);
    const t = team(g.teamTurn);
    let main = "", c = "";
    switch (g.phase) {
      case "submit": {
        const done = S.room.players.filter((p) => (g.submittedBy[p.id] || 0) >= g.opts.namesPerPlayer).length;
        main = `<div class="stage">
          <div class="mega">🎩</div>
          <div class="headline">Fill the hat!</div>
          <div class="sub" style="font-size:30px">Everyone: type ${g.opts.namesPerPlayer} name${g.opts.namesPerPlayer > 1 ? "s" : ""} on your phone. People, animals, characters, anything!</div>
          <div class="progress-avatars">${S.room.players.map((p) => { const n = g.submittedBy[p.id] || 0; return `<div class="pa ${p.connected ? "" : "muted"}"><span class="a">${p.avatar}<b>${n >= g.opts.namesPerPlayer ? "✅" : n ? n : ""}</b></span>${esc(p.name)}</div>`; }).join("")}</div>
          <div class="sub">${g.totalCards} in the hat · ${done}/${S.room.players.length} done</div>
        </div>`;
        c = `<button class="btn ghost" data-g="fillRandom">🎲 Fill the rest with pictures</button><button class="btn yes" data-g="beginPlay">▶ Start playing</button>`;
        break;
      }
      case "ready":
        main = `<div class="stage">
          ${ruleEl(g, true)}
          ${scoreboard(g)}
          <div class="sub" style="font-size:34px">Next up</div>
          <div class="headline" style="--team:${t.color}"><span class="team-badge" style="font-size:44px;--team:${t.color}">${t.emoji} ${esc(t.name)}</span></div>
          <div class="headline">${giver ? `${giver.avatar} ${esc(giver.name)}` : "?"}</div>
          <div class="sub" style="font-size:30px">${giver && !giver.connected ? "📵 Their phone is asleep. Wake it up, or skip them." : "Press START on your phone when you're ready!"}${g.turnMs < g.opts.turnSeconds * 1000 ? ` (⏱ ${Math.ceil(g.turnMs / 1000)}s left over)` : ""}</div>
          <div class="sub">🎩 ${g.hatCount} names in the hat</div>
        </div>`;
        c = `<button class="btn ghost" data-g="skipGiver">⏭ Skip player</button><button class="btn yes" data-g="startTurn">▶ Start turn</button>`;
        break;
      case "turn":
        main = `<div class="stage">
          <div class="row" style="gap:24px"><span class="team-badge" style="font-size:40px;--team:${t.color}">${t.emoji} ${esc(t.name)}</span><span class="headline">${giver ? `${giver.avatar} ${esc(giver.name)}` : ""}</span></div>
          <div class="mega">${timerEl(g, "", true)}</div>
          <div style="width:min(900px,90%)">${barEl(g)}</div>
          ${ruleEl(g, true)}
          <div class="row" style="gap:40px;font-size:36px;font-weight:800"><span>✅ ${g.turnGotCount} this turn</span><span>🎩 ${g.hatCount} left</span></div>
          ${scoreboard(g)}
        </div>`;
        c = `<button class="btn ghost" data-g="pause">${g.pausedLeft != null ? "▶ Resume" : "⏸ Pause"}</button><button class="btn bad" data-g="endTurn">⏹ End turn</button>`;
        break;
      case "turnEnd":
        main = `<div class="stage">
          <div class="headline">⏰ Time's up!</div>
          <div class="sub" style="font-size:36px">${giver ? `${giver.avatar} ${esc(giver.name)}` : ""} got <b>${g.turnGot.length}</b></div>
          <div class="gotlist">${g.turnGot.map((x) => `<span>${x.emoji || ""} ${esc(x.text)}</span>`).join("")}</div>
          ${scoreboard(g, false)}
          <div class="sub">🎩 ${g.hatCount} names still in the hat</div>
        </div>`;
        c = `<button class="btn yes" data-g="nextTurn">▶ Next player</button>`;
        break;
      case "roundEnd": {
        const next = g.rounds[g.round + 1];
        main = `<div class="stage">
          <div class="headline">🎉 Round ${g.round + 1} done!</div>
          <div class="gotlist">${g.turnGot.map((x) => `<span>${x.emoji || ""} ${esc(x.text)}</span>`).join("")}</div>
          ${scoreboard(g, false)}
          <div class="sub" style="font-size:34px">Same names, new rule:</div>
          <div class="rule" style="font-size:44px"><span class="e" style="font-size:90px">${next.emoji}</span><span>Round ${g.round + 2}: ${esc(next.name)}<br><small class="muted">${esc(next.rule)}</small></span></div>
        </div>`;
        c = `<button class="btn yes" data-g="nextRound">▶ Start round ${g.round + 2}</button>`;
        break;
      }
      case "gameOver": {
        const max = Math.max(...g.totals);
        const winners = g.totals.map((v, i) => (v === max ? i : -1)).filter((i) => i >= 0);
        main = `<div class="stage">
          <div class="mega">🏆</div>
          <div class="headline">${winners.length > 1 ? "It's a tie!" : `${team(winners[0]).emoji} ${esc(team(winners[0]).name)} win!`}</div>
          ${scoreboard(g, false)}
          <div class="sub">Round by round: ${g.scores.map((r, i) => `R${i + 1} ${r.join("–")}`).join(" · ")}</div>
        </div>`;
        c = `<button class="btn yes" data-g="playAgain">🔁 Play again (same hat)</button>`;
        break;
      }
    }
    return [main, c];
  }

  // ---------- phone ----------
  function playerView() {
    const me = S.me;
    if (!me) return connectingView();
    if (!S.room.gameId) return playerLobby();
    if (S.room.gameId === "namegame") return playerNameGame(S.game);
    return connectingView();
  }

  function playerLobby() {
    const me = S.me, t = team(me.team);
    const helper = S.controller ? `<div class="helper"><span class="lbl">⭐ You're the helper. You can start the game from here.</span>
      <button class="btn yes block" data-act="start">▶ Start ${esc((S.room.games.find((x) => x.id === ui.pickedGame) || S.room.games[0]).title)}</button></div>` : "";
    return `<div class="screen center tinted" ${tstyle(me.team)} style="--team:${t.color}">
      <div class="huge-emoji">${me.avatar}</div>
      <h1 class="title">${esc(me.name)}</h1>
      <span class="team-badge" style="--team:${t.color};background:${t.color}">${t.emoji} Team ${esc(t.name)}</span>
      <div class="sub" style="font-size:28px">You're in! 📺 Look at the big screen.</div>
      <div class="sub">${S.room.players.length} players here</div>
      <button class="btn ghost small" data-act="switchTeam">🔄 Switch team</button>
      ${helper}
    </div>`;
  }

  function phoneHelper(g) {
    if (!S.controller || S.role === "host") return "";
    const b = [];
    if (g.phase === "submit") b.push(`<button class="btn small ghost" data-g="fillRandom">🎲 Fill rest</button>`, `<button class="btn small yes" data-g="beginPlay">▶ Start playing</button>`);
    if (g.phase === "ready") b.push(`<button class="btn small ghost" data-g="skipGiver">⏭ Skip player</button>`, g.isGiver ? "" : `<button class="btn small yes" data-g="startTurn">▶ Start turn</button>`);
    if (g.phase === "turn") b.push(`<button class="btn small ghost" data-g="pause">${g.pausedLeft != null ? "▶ Resume" : "⏸ Pause"}</button>`, `<button class="btn small bad" data-g="endTurn">⏹ End turn</button>`);
    if (g.phase === "turnEnd" && !g.isGiver) b.push(`<button class="btn small yes" data-g="nextTurn">▶ Next player</button>`);
    if (g.phase === "roundEnd") b.push(`<button class="btn small yes" data-g="nextRound">▶ Next round</button>`);
    if (g.phase === "gameOver") b.push(`<button class="btn small yes" data-g="playAgain">🔁 Play again</button>`, `<button class="btn small ghost" data-act="endGame">🚪 Back to lobby</button>`);
    if (!b.filter(Boolean).length) return "";
    return `<div class="helper"><span class="lbl">⭐ Helper controls</span>${b.join("")}</div>`;
  }

  function playerNameGame(g) {
    const me = S.me, myTeam = me.team, t = team(myTeam), turnTeam = team(g.teamTurn);
    const giver = player(g.giver);
    const myTurnTeam = myTeam === g.teamTurn;
    let body = "";
    switch (g.phase) {
      case "submit": {
        const need = g.opts.namesPerPlayer - g.myCards.length;
        body = need > 0 ? `
          <div class="center" style="text-align:center"><div class="big-emoji">🎩</div><h2 style="font-size:34px">Put ${need} name${need > 1 ? "s" : ""} in the hat</h2>
          <div class="muted">A person, an animal, a character… anything!</div></div>
          <form data-form="submitName" style="display:grid;gap:12px">
            <input id="nm" class="input" maxlength="40" placeholder="Type a name" autocomplete="off" enterkeyhint="done" data-reset="1">
            <button class="btn yes block" type="submit">➕ Add to hat</button>
          </form>
          <button class="btn ghost block" data-g="submit" data-random="1">🎲 Surprise me</button>`
          : `<div class="center" style="text-align:center"><div class="huge-emoji">✅</div><h2 style="font-size:36px">All done!</h2><div class="sub">Waiting for everyone else…</div></div>`;
        body += g.myCards.length ? `<div class="panel"><div class="muted" style="font-size:18px">Your secret names (tap ✖ to take one back)</div>
          <div class="row wrap" style="margin-top:8px">${g.myCards.map((c) => `<button class="chip" data-g="unsubmit" data-id="${c.id}">${c.emoji || "📝"} ${esc(c.text)} ✖</button>`).join("")}</div></div>` : "";
        break;
      }
      case "ready":
        if (g.isGiver) {
          body = `<div class="center" style="text-align:center;display:flex;flex-direction:column;gap:14px">
            <h2 style="font-size:40px">It's YOUR turn! 🎉</h2>
            ${ruleEl(g)}
            <div class="sub">Your team guesses. ${g.turnMs < g.opts.turnSeconds * 1000 ? `You have ${Math.ceil(g.turnMs / 1000)}s left over.` : `You have ${Math.ceil(g.turnMs / 1000)} seconds.`}</div>
            <button class="btn yes giant block" data-g="startTurn">▶ START</button></div>`;
        } else {
          body = `<div class="center" style="text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
            <div class="huge-emoji">${giver ? giver.avatar : "⏳"}</div>
            <h2 style="font-size:34px">${giver ? esc(giver.name) : "Someone"} is up next</h2>
            <span class="team-badge" style="background:${turnTeam.color}">${turnTeam.emoji} ${esc(turnTeam.name)}</span>
            <div class="sub" style="font-size:26px">${myTurnTeam ? "Get ready to guess! 🗣️" : "Get ready to watch 👀"}</div>
            ${ruleEl(g)}</div>`;
        }
        break;
      case "turn":
        if (g.isGiver) {
          const card = g.card;
          body = `<div class="row"><span class="team-badge" style="background:${t.color}">${t.emoji}</span><div class="grow">${barEl(g)}</div><span class="timer" style="font-size:44px">${timerEl(g)}</span></div>
            <div class="rule" style="font-size:20px"><span class="e">${g.rounds[g.round].emoji}</span>${esc(g.rounds[g.round].rule)}</div>
            ${card ? `<div class="card">${card.emoji ? `<div class="emoji">${card.emoji}</div>` : ""}<div class="word">${esc(card.text)}</div></div>` : `<div class="card"><div class="word">…</div></div>`}
            ${g.pausedLeft != null ? `<div class="sub center" style="text-align:center">⏸ Paused</div>` : ""}
            <button class="btn yes giant block" data-g="got" data-card="${card ? card.id : ""}">✅ Got it!</button>
            <div class="row">
              ${g.opts.skips ? `<button class="btn no grow" data-g="skip" data-card="${card ? card.id : ""}" ${g.canSkip ? "" : "disabled"}>⏭ Skip</button>` : ""}
              <button class="btn ghost grow" data-g="undo" ${g.turnGotCount ? "" : "disabled"}>↩️ Oops</button>
            </div>
            <div class="muted center" style="text-align:center">✅ ${g.turnGotCount} · 🎩 ${g.hatCount} left</div>`;
        } else if (myTurnTeam) {
          body = `<div class="center" style="text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
            <div class="huge-emoji">🗣️</div><h2 style="font-size:48px">GUESS!</h2>
            <div class="sub" style="font-size:26px">Shout out what ${giver ? esc(giver.name) : "they"} ${g.round === 2 ? "acts out" : "says"}!</div>
            <div style="font-size:96px">${timerEl(g)}</div><div style="width:100%">${barEl(g)}</div>
            ${ruleEl(g)}</div>`;
        } else {
          body = `<div class="center" style="text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
            <div class="huge-emoji">🤫</div><h2 style="font-size:40px">Shh… just watch!</h2>
            <span class="team-badge" style="background:${turnTeam.color}">${turnTeam.emoji} ${esc(turnTeam.name)} are guessing</span>
            <div style="font-size:80px">${timerEl(g)}</div><div style="width:100%">${barEl(g)}</div></div>`;
        }
        break;
      case "turnEnd":
        body = `<div class="center" style="text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
          <div class="huge-emoji">⏰</div><h2 style="font-size:40px">Time's up!</h2>
          <div class="sub" style="font-size:26px">${giver ? esc(giver.name) : ""} got ${g.turnGot.length}</div>
          ${g.isGiver ? `<button class="btn yes block giant" data-g="nextTurn">👍 Done</button>` : `<div class="sub">📺 Look at the big screen</div>`}</div>`;
        break;
      case "roundEnd":
        body = `<div class="center" style="text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
          <div class="huge-emoji">🎉</div><h2 style="font-size:40px">Round ${g.round + 1} done!</h2>
          <div class="sub">Next round:</div>
          <div class="rule"><span class="e">${g.rounds[g.round + 1].emoji}</span>${esc(g.rounds[g.round + 1].name)}</div></div>`;
        break;
      case "gameOver": {
        const max = Math.max(...g.totals), won = g.totals[myTeam] === max;
        body = `<div class="center" style="text-align:center;display:flex;flex-direction:column;gap:14px;align-items:center">
          <div class="huge-emoji">${won ? "🏆" : "👏"}</div><h2 style="font-size:40px">${won ? "Your team won!" : "Good game!"}</h2>
          <div class="sub">${esc(t.name)}: ${g.totals[myTeam] ?? 0}</div></div>`;
        break;
      }
    }
    return `<div class="screen tinted" style="--team:${t.color}">
      <div class="row muted" style="font-size:18px"><span>${me.avatar} ${esc(me.name)}</span><span class="grow"></span><span>${t.emoji} ${esc(t.name)}</span></div>
      ${body}
      ${phoneHelper(g)}
    </div>`;
  }

  // ---------- modal (host: player menu) ----------
  function modalView() {
    if (!ui.modal || !S) return "";
    const p = player(ui.modal.pid);
    if (!p) { ui.modal = null; return ""; }
    return `<div class="modal-bg" data-act="closeModal"><div class="modal" data-stop="1">
      <div class="row"><span class="big-emoji" style="font-size:64px">${p.avatar}</span><h2>${esc(p.name)}</h2></div>
      ${S.room.teams.map((t, i) => (i === p.team ? "" : `<button class="btn small block" style="background:${t.color};color:#fff" data-act="move" data-pid="${p.id}" data-team="${i}">Move to ${t.emoji} ${esc(t.name)}</button>`)).join("")}
      ${p.vip ? "" : `<button class="btn small ghost block" data-act="vip" data-pid="${p.id}">⭐ Make helper</button>`}
      <button class="btn small bad block" data-act="kick" data-pid="${p.id}">Remove</button>
      <button class="btn small ghost block" data-act="closeModal">Close</button>
    </div></div>`;
  }

  // ---------- events ----------
  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-act],[data-g]");
    if (!el) return;
    const d = el.dataset;
    if (d.g) {
      const extra = {};
      if (d.card !== undefined) extra.card = d.card;
      if (d.id) extra.id = d.id;
      if (d.random) extra.random = true;
      if (d.g === "endTurn" && route.kind !== "host" && !confirmInline(el)) return;
      gsend(d.g, extra);
      buzz(20);
      return;
    }
    switch (d.act) {
      case "home": ui.fatal = null; S = null; connectParams = null; wantOpen = false; sock?.close(); go("/"); break;
      case "create": await createRoom(); break;
      case "avatar": ui.joinAvatar = d.v; render(); break;
      case "pick": ui.pickedGame = d.v; render(); break;
      case "opt": {
        let v = d.v; if (v === "true") v = true; else if (v === "false") v = false; else if (!isNaN(+v)) v = +v;
        ui.opts[d.k] = v; render(); break;
      }
      case "teams": send("setTeams", { n: +d.v }); break;
      case "shuffle": send("shuffleTeams"); break;
      case "pmenu": ui.modal = { pid: d.pid }; render(); break;
      case "closeModal": if (e.target === el || el.tagName === "BUTTON") { ui.modal = null; render(); } break;
      case "move": send("movePlayer", { pid: d.pid, team: +d.team }); ui.modal = null; render(); break;
      case "vip": send("setVip", { pid: d.pid }); ui.modal = null; render(); break;
      case "kick": send("kick", { pid: d.pid }); ui.modal = null; render(); break;
      case "switchTeam": send("movePlayer", { pid: S.me.id, team: (S.me.team + 1) % S.room.teamCount }); break;
      case "start": {
        const g = S.room.games.find((x) => x.id === ui.pickedGame) || S.room.games[0];
        const opts = route.kind === "host" && ui.opts ? { ...ui.opts } : { ...g.defaultOpts };
        delete opts._for;
        send("startGame", { game: g.id, opts });
        break;
      }
      case "endGame": if (confirmInline(el)) send("endGame"); break;
    }
  });

  // two-tap confirm for destructive buttons, no browser dialogs
  function confirmInline(el) {
    if (el.dataset.armed) return true;
    el.dataset.armed = "1";
    const txt = el.innerHTML;
    el.innerHTML = "Tap again to confirm";
    setTimeout(() => { if (el.isConnected) { el.innerHTML = txt; delete el.dataset.armed; } }, 2500);
    return false;
  }

  document.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target.dataset.form;
    if (f === "joincode") {
      const c = document.getElementById("code").value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(c)) { toast("Codes are 4 letters"); return; }
      go(`/${c}`);
    } else if (f === "join") {
      const name = document.getElementById("name").value.trim();
      if (!name) { toast("Type your name first"); document.getElementById("name").focus(); return; }
      connect({ code: route.code, q: { role: "player", name, avatar: ui.joinAvatar } });
      wake();
      render();
    } else if (f === "submitName") {
      const i = document.getElementById("nm");
      const text = i.value.trim();
      if (!text) return;
      gsend("submit", { text });
      i.value = "";
    }
  });

  async function createRoom() {
    try {
      const r = await fetch("/api/rooms", { method: "POST" });
      if (!r.ok) throw new Error();
      const { code, hostToken } = await r.json();
      store.set(`fg:host:${code}`, { hostToken });
      go(`/host/${code}`);
    } catch { toast("Couldn't create a room. Try again."); }
  }

  // ---------- boot ----------
  function boot() {
    wantOpen = false; sock?.close(); sock = null; S = null; connectParams = null; ui.fatal = null;
    if (route.kind === "host") {
      const h = store.get(`fg:host:${route.code}`);
      if (!h) { ui.fatal = "This screen isn't the host for that room."; render(); return; }
      connect({ code: route.code, q: { role: "host", token: h.hostToken } });
      wake();
    } else if (route.kind === "player") {
      const p = store.get(`fg:player:${route.code}`);
      if (p) connect({ code: route.code, q: { role: "player", token: p.token } });
    }
    render();
  }
  boot();
  window.addEventListener("load", () => { if (route.kind === "host") render(); });
})();
