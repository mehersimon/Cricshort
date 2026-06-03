/* ================================================================
   setup.js – Match Setup Logic for CricShort
================================================================ */

const Setup = (() => {

  let _step  = 1;
  let _tossWinner   = null;
  let _tossDecision = null;

  /* ── Navigate steps ── */
  function goStep(n) {
    document.querySelectorAll('.setup-step').forEach(el => el.classList.remove('active'));
    const el = document.getElementById('setup-step-' + n);
    if (el) { el.classList.add('active'); el.scrollTop = 0; }
    _step = n;
    // Scroll setup screen to top
    const screen = document.getElementById('screen-setup');
    if (screen) screen.scrollTop = 0;
  }

  /* ── Step 1: Basic info → validate → build player inputs ── */
  function step1Next() {
    const overs   = parseInt(document.getElementById('inp-overs').value)   || 0;
    const players = parseInt(document.getElementById('inp-players').value) || 0;
    const teamA   = document.getElementById('inp-team-a').value.trim();
    const teamB   = document.getElementById('inp-team-b').value.trim();

    if (!teamA) { App.toast('Enter Team A name'); return; }
    if (!teamB) { App.toast('Enter Team B name'); return; }
    if (teamA.toLowerCase() === teamB.toLowerCase()) { App.toast('Team names must be different'); return; }
    if (overs < 1)   { App.toast('Overs must be at least 1'); return; }
    if (players < 2) { App.toast('Need at least 2 players per team'); return; }

    buildPlayerInputs('team-a-players', teamA, players);
    buildPlayerInputs('team-b-players', teamB, players);
    document.getElementById('step2-title').textContent = `👕 ${teamA} Players`;
    document.getElementById('step3-title').textContent = `👕 ${teamB} Players`;

    goStep(2);
  }

  function buildPlayerInputs(containerId, teamName, count) {
    const cont = document.getElementById(containerId);
    cont.innerHTML = '';
    for (let i = 1; i <= count; i++) {
      const row = document.createElement('div');
      row.className = 'player-input-row';
      row.innerHTML = `
        <span class="player-num">#${i}</span>
        <input type="text" placeholder="Player ${i} name" value="Player ${i}" class="player-inp" data-team="${teamName}" data-idx="${i-1}" />
      `;
      cont.appendChild(row);
    }
  }

  /* ── Step 2: Team A players → validate → Step 3 ── */
  function step2Next() {
    const names = getPlayerNames('team-a-players');
    if (!validatePlayerNames(names, 'Team A')) return;
    goStep(3);
  }

  /* ── Step 3: Team B players → validate → Step 4 (toss) ── */
  function step3Next() {
    const names = getPlayerNames('team-b-players');
    if (!validatePlayerNames(names, 'Team B')) return;

    // Build toss winner pills
    const teamA = document.getElementById('inp-team-a').value.trim();
    const teamB = document.getElementById('inp-team-b').value.trim();
    const cont  = document.getElementById('toss-winner-pills');
    cont.innerHTML = `
      <button class="pill" data-val="${teamA}" onclick="Setup.selectTossWinner('${escHtml(teamA)}')">${escHtml(teamA)}</button>
      <button class="pill" data-val="${teamB}" onclick="Setup.selectTossWinner('${escHtml(teamB)}')">${escHtml(teamB)}</button>
    `;
    _tossWinner = null;
    _tossDecision = null;
    document.querySelectorAll('#toss-decision-pills .pill').forEach(p => p.classList.remove('selected'));
    document.getElementById('toss-result-box').style.display = 'none';
    goStep(4);
  }

  /* ── Toss selections ── */
  function selectTossWinner(team) {
    _tossWinner = team;
    document.querySelectorAll('#toss-winner-pills .pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.val === team);
    });
    updateTossResult();
  }

  function selectTossDecision(decision) {
    _tossDecision = decision;
    document.querySelectorAll('#toss-decision-pills .pill').forEach(p => {
      p.classList.toggle('selected', p.dataset.val === decision);
    });
    updateTossResult();
  }

  function updateTossResult() {
    if (!_tossWinner || !_tossDecision) return;
    const box     = document.getElementById('toss-result-box');
    const teamA   = document.getElementById('inp-team-a').value.trim();
    const teamB   = document.getElementById('inp-team-b').value.trim();
    const batting = _tossDecision === 'bat' ? _tossWinner : (_tossWinner === teamA ? teamB : teamA);
    const bowling = batting === teamA ? teamB : teamA;
    box.style.display = 'block';
    box.textContent   = `🏏 ${batting} will bat first`;
    box._battingFirst = batting;
    box._bowlingFirst = bowling;
  }

  /* ── Step 4: Toss → step 5 (opening players) ── */
  function step4Next() {
    if (!_tossWinner)   { App.toast('Select toss winner'); return; }
    if (!_tossDecision) { App.toast('Select bat or bowl'); return; }

    const box     = document.getElementById('toss-result-box');
    const teamA   = document.getElementById('inp-team-a').value.trim();
    const teamB   = document.getElementById('inp-team-b').value.trim();
    const batting = box._battingFirst;
    const bowling = box._bowlingFirst;

    const battingPlayers = batting === teamA
      ? getPlayerNames('team-a-players')
      : getPlayerNames('team-b-players');
    const bowlingPlayers = batting === teamA
      ? getPlayerNames('team-b-players')
      : getPlayerNames('team-a-players');

    // Populate opening selects
    populateSelect('sel-striker',    battingPlayers);
    populateSelect('sel-nonstriker', battingPlayers);
    populateSelect('sel-bowler',     bowlingPlayers);

    // Default non-striker to second player
    const nsEl = document.getElementById('sel-nonstriker');
    if (nsEl.options.length > 1) nsEl.selectedIndex = 1;

    goStep(5);
  }

  /* ── Step 5: Select opening players → start match ── */
  function startMatch() {
    const striker    = document.getElementById('sel-striker').value;
    const nonStriker = document.getElementById('sel-nonstriker').value;
    const bowler     = document.getElementById('sel-bowler').value;

    if (striker === nonStriker) { App.toast('Striker and Non-Striker must be different'); return; }

    const teamA    = document.getElementById('inp-team-a').value.trim();
    const teamB    = document.getElementById('inp-team-b').value.trim();
    const overs    = parseInt(document.getElementById('inp-overs').value);
    const players  = parseInt(document.getElementById('inp-players').value);
    const restrict = document.getElementById('inp-restrict-bowl').checked;
    const tournament = document.getElementById('inp-tournament').value.trim();
    const matchName  = document.getElementById('inp-match-name').value.trim();

    const box     = document.getElementById('toss-result-box');
    const batting = box._battingFirst;
    const bowling = box._bowlingFirst;

    const teamAPlayers = getPlayerNames('team-a-players');
    const teamBPlayers = getPlayerNames('team-b-players');

    // Create match
    Engine.newMatch({
      tournament, matchName,
      teamA, teamB, teamAPlayers, teamBPlayers,
      overs, playersPerTeam: players,
      restrictConsec: restrict,
      tossWinner: _tossWinner,
      tossDecision: _tossDecision,
      battingFirst: batting,
      bowlingFirst: bowling,
    });

    const battingPlayers = batting === teamA ? teamAPlayers : teamBPlayers;
    const bowlingPlayers = batting === teamA ? teamBPlayers : teamAPlayers;

    Engine.startInnings(batting, bowling, battingPlayers, bowlingPlayers, striker, nonStriker, bowler);

    // Save and go to scoring
    DB.saveMatch(Engine.getMatch());
    App.goTo('scoring');
    Scorer.refresh();
  }

  /* ── Back button ── */
  function stepBack(toStep) { goStep(toStep); }

  /* ── Utilities ── */
  function getPlayerNames(containerId) {
    return Array.from(document.querySelectorAll(`#${containerId} .player-inp`))
      .map(inp => inp.value.trim() || inp.placeholder);
  }

  function validatePlayerNames(names, teamLabel) {
    const unique = new Set(names.map(n => n.toLowerCase()));
    if (unique.size !== names.length) {
      App.toast(`${teamLabel}: player names must be unique`);
      return false;
    }
    if (names.some(n => !n)) {
      App.toast(`${teamLabel}: fill all player names`);
      return false;
    }
    return true;
  }

  function populateSelect(id, options) {
    const sel = document.getElementById(id);
    sel.innerHTML = options.map(o => `<option value="${escHtml(o)}">${escHtml(o)}</option>`).join('');
  }

  function escHtml(str) {
    return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  /* ── Reset for new match ── */
  function reset() {
    _tossWinner = null;
    _tossDecision = null;
    document.getElementById('inp-tournament').value = '';
    document.getElementById('inp-match-name').value  = '';
    document.getElementById('inp-team-a').value = '';
    document.getElementById('inp-team-b').value = '';
    document.getElementById('inp-overs').value  = '10';
    document.getElementById('inp-players').value = '6';
    document.getElementById('inp-restrict-bowl').checked = true;
    goStep(1);
  }

  return { step1Next, step2Next, step3Next, step4Next, startMatch, stepBack, selectTossWinner, selectTossDecision, reset };
})();
