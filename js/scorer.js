/* ================================================================
   scorer.js – Live Scoring Screen for CricShort
   Handles all ball-by-ball scoring, modals, and UI updates.
================================================================ */

const Scorer = (() => {

  /* ────────────────────────────────────────────────────────────
     MAIN ENTRY – process a ball
  ──────────────────────────────────────────────────────────── */
  function ball(type) {
    const result = Engine.recordBall(type);

    if (result.status === 'innings_over') {
      App.toast('Innings already complete');
      return;
    }

    // Visual flash
    flashScore(type);

    // Save state
    DB.saveMatch(Engine.getMatch());

    // Handle cascading events in order
    if (result.inningsOver || result.matchWon) {
      refresh();
      setTimeout(() => handleInningsEnd(result.matchWon), 400);
      return;
    }

    if (result.needNextBatsman) {
      refresh();
      setTimeout(() => showNextBatsmanModal(), 300);
      return;
    }

    if (result.overComplete) {
      refresh();
      setTimeout(() => showOverSummaryModal(), 300);
      return;
    }

    refresh();
  }

  /* ────────────────────────────────────────────────────────────
     UNDO
  ──────────────────────────────────────────────────────────── */
  function undo() {
    const ok = Engine.undoLastBall();
    if (!ok) { App.toast('Nothing to undo'); return; }
    DB.saveMatch(Engine.getMatch());
    refresh();
    App.toast('Last ball undone ↩');
  }

  /* ────────────────────────────────────────────────────────────
     END INNINGS (manual)
  ──────────────────────────────────────────────────────────── */
  function endInnings() {
    const inn = Engine.current();
    if (!inn) return;
    if (inn.completed) { App.toast('Innings already ended'); return; }

    Modal.show('End Innings?', `
      <p style="color:var(--text2);margin-bottom:16px">
        Current score: <strong style="color:var(--text)">${inn.score}/${inn.wickets}</strong>
        in <strong style="color:var(--text)">${Engine.oversDisplay(inn.balls)}</strong> overs.
        <br><br>End the innings now?
      </p>
      <div class="modal-player-list">
        <button class="modal-player-btn" onclick="Scorer._confirmEndInnings()" style="color:var(--danger)">⏹ Yes, End Innings</button>
        <button class="modal-player-btn" onclick="Modal.hide()">Cancel</button>
      </div>
    `);
  }

  function _confirmEndInnings() {
    Modal.hide();
    handleInningsEnd(false);
  }

  /* ────────────────────────────────────────────────────────────
     INNINGS END LOGIC
  ──────────────────────────────────────────────────────────── */
  function handleInningsEnd(matchWon) {
    const match = Engine.getMatch();

    if (match.currentInnings === 0) {
      // First innings complete
      Engine.completeInnings();
      const inn = match.innings[0];
      const target = inn.score + 1;

      Modal.show('1st Innings Complete!', `
        <div class="over-summary-grid">
          <div class="over-summary-stat">
            <div class="stat-val">${inn.score}</div>
            <div class="stat-key">Runs</div>
          </div>
          <div class="over-summary-stat">
            <div class="stat-val">${inn.wickets}</div>
            <div class="stat-key">Wickets</div>
          </div>
          <div class="over-summary-stat">
            <div class="stat-val">${Engine.oversDisplay(inn.balls)}</div>
            <div class="stat-key">Overs</div>
          </div>
        </div>
        <p style="margin:16px 0 8px;color:var(--text2);text-align:center">
          🎯 Target for <strong style="color:var(--text)">${match.battingFirst === match.teamA ? match.teamB : match.teamA}</strong>:
          <span style="color:var(--primary);font-family:'Barlow Condensed',sans-serif;font-size:28px;font-weight:800"> ${target}</span>
        </p>
        <button class="modal-player-btn btn-primary" onclick="Scorer._startSecondInnings()">Start 2nd Innings →</button>
      `);

      DB.saveMatch(Engine.getMatch());

    } else {
      // Second innings complete → show result
      Engine.completeInnings();
      const result = Engine.calcResult();
      DB.saveMatch(Engine.getMatch());
      Modal.hide();
      App.goTo('result');
      Result.render();
    }
  }

  /* ────────────────────────────────────────────────────────────
     SECOND INNINGS SETUP MODAL
  ──────────────────────────────────────────────────────────── */
  function _startSecondInnings() {
    Modal.hide();
    const match = Engine.getMatch();
    const battingTeam  = match.battingFirst === match.teamA ? match.teamB : match.teamA;
    const bowlingTeam  = match.battingFirst === match.teamA ? match.teamA : match.teamB;
    const battingPl    = battingTeam === match.teamA ? match.teamAPlayers : match.teamBPlayers;
    const bowlingPl    = bowlingTeam === match.teamA ? match.teamAPlayers : match.teamBPlayers;

    showOpeningPlayersModal(battingPl, bowlingPl, (striker, nonStriker, bowler) => {
      Engine.startSecondInnings(battingPl, bowlingPl, striker, nonStriker, bowler);
      DB.saveMatch(Engine.getMatch());
      refresh();
      Modal.hide();
    });
  }

  function showOpeningPlayersModal(battingPlayers, bowlingPlayers, onConfirm) {
    let selStriker    = battingPlayers[0];
    let selNonStriker = battingPlayers.length > 1 ? battingPlayers[1] : battingPlayers[0];
    let selBowler     = bowlingPlayers[0];

    function buildHTML() {
      return `
        <div class="form-group">
          <label style="color:var(--text2);font-size:12px;text-transform:uppercase;letter-spacing:0.5px">Striker (On Strike)</label>
          <select id="modal-striker" class="styled-select" onchange="Scorer._updateOpeningModal()">
            ${battingPlayers.map(p => `<option value="${esc(p)}"${p===selStriker?' selected':''}>${esc(p)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label style="color:var(--text2);font-size:12px;text-transform:uppercase;letter-spacing:0.5px">Non-Striker</label>
          <select id="modal-nonstriker" class="styled-select" onchange="Scorer._updateOpeningModal()">
            ${battingPlayers.map(p => `<option value="${esc(p)}"${p===selNonStriker?' selected':''}>${esc(p)}</option>`).join('')}
          </select>
        </div>
        <div class="form-group">
          <label style="color:var(--text2);font-size:12px;text-transform:uppercase;letter-spacing:0.5px">Opening Bowler</label>
          <select id="modal-bowler" class="styled-select">
            ${bowlingPlayers.map(p => `<option value="${esc(p)}"${p===selBowler?' selected':''}>${esc(p)}</option>`).join('')}
          </select>
        </div>
        <button class="modal-player-btn btn-primary" style="margin-top:8px" onclick="Scorer._confirmOpeningModal()">Start →</button>
      `;
    }

    Scorer.__openingModalCallback = onConfirm;
    Modal.show('Select Opening Players', buildHTML());
  }

  function _updateOpeningModal() {}  // placeholder (selects handle themselves)

  function _confirmOpeningModal() {
    const striker    = document.getElementById('modal-striker')?.value;
    const nonStriker = document.getElementById('modal-nonstriker')?.value;
    const bowler     = document.getElementById('modal-bowler')?.value;
    if (!striker || !nonStriker || !bowler) { App.toast('Select all players'); return; }
    if (striker === nonStriker) { App.toast('Striker and Non-Striker must differ'); return; }
    if (Scorer.__openingModalCallback) Scorer.__openingModalCallback(striker, nonStriker, bowler);
  }

  /* ────────────────────────────────────────────────────────────
     NEXT BATSMAN MODAL
  ──────────────────────────────────────────────────────────── */
  function showNextBatsmanModal() {
    const inn       = Engine.current();
    const available = Engine.getAvailableBatsmen(inn);

    if (!available.length) {
      // All out – end innings
      handleInningsEnd(false);
      return;
    }

    const listHTML = available.map(b => `
      <button class="modal-player-btn" onclick="Scorer._selectNextBatsman('${esc(b.name)}')">
        🏏 ${b.name}
      </button>
    `).join('');

    Modal.show('Select Next Batsman', `<div class="modal-player-list">${listHTML}</div>`);
  }

  function _selectNextBatsman(name) {
    Engine.setNextBatsman(name);
    DB.saveMatch(Engine.getMatch());
    Modal.hide();
    refresh();
  }

  /* ────────────────────────────────────────────────────────────
     OVER SUMMARY + NEXT BOWLER MODAL
  ──────────────────────────────────────────────────────────── */
  function showOverSummaryModal() {
    const inn      = Engine.current();
    const match    = Engine.getMatch();
    const overDone = inn.overHistory.length; // just completed over number
    const overBalls = inn.overHistory[overDone - 1] || [];

    // Runs in the over
    const overRuns = overBalls.reduce((acc, b) => {
      if (b.chipType === 'run1') return acc + 1;
      if (b.chipType === 'run2') return acc + 2;
      if (b.chipType === 'run3') return acc + 3;
      if (b.chipType === 'run4') return acc + 4;
      if (b.chipType === 'wide' || b.chipType === 'noball') return acc + 1;
      return acc;
    }, 0);

    const lastBowlerName = Engine.getLastBowlerName();
    const available      = Engine.getAvailableBowlers(inn, match.restrictConsec, lastBowlerName);

    const ballsHTML = overBalls.map(b => `<span class="ball-chip ${b.chipType}">${b.label}</span>`).join('');

    const bowlerListHTML = available.length
      ? available.map(b => `
          <button class="modal-player-btn" onclick="Scorer._selectNextBowler('${esc(b.name)}')">
            🎳 ${b.name}
            <span style="color:var(--text3);font-size:12px;float:right">${Engine.oversDisplay(b.balls)} ov | ${b.wickets}W-${b.runs}R</span>
          </button>
        `).join('')
      : `<p style="color:var(--text2);text-align:center;padding:12px">No available bowlers</p>`;

    Modal.show(`End of Over ${overDone}`, `
      <div style="margin-bottom:12px">
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${ballsHTML}</div>
        <div class="over-summary-grid">
          <div class="over-summary-stat">
            <div class="stat-val">${overRuns}</div>
            <div class="stat-key">Runs</div>
          </div>
          <div class="over-summary-stat">
            <div class="stat-val">${inn.score}/${inn.wickets}</div>
            <div class="stat-key">Score</div>
          </div>
          <div class="over-summary-stat">
            <div class="stat-val">${Engine.crr(inn.score, inn.balls)}</div>
            <div class="stat-key">CRR</div>
          </div>
        </div>
      </div>
      <h4 style="font-family:'Barlow Condensed',sans-serif;font-size:15px;text-transform:uppercase;letter-spacing:1px;color:var(--text2);margin-bottom:10px">Select Next Bowler</h4>
      <div class="modal-player-list">${bowlerListHTML}</div>
    `);
  }

  function _selectNextBowler(name) {
    Engine.setNextBowler(name);
    DB.saveMatch(Engine.getMatch());
    Modal.hide();

    // Check if wicket was pending before over ended
    const inn = Engine.current();
    if (inn && Engine.getAvailableBatsmen(inn).length > 0 && inn.strikerIdx !== null) {
      const striker = inn.batsmen[inn.strikerIdx];
      if (striker && striker.status === 'out') {
        showNextBatsmanModal();
        return;
      }
    }

    refresh();
  }

  /* ────────────────────────────────────────────────────────────
     SCORECARD VIEW
  ──────────────────────────────────────────────────────────── */
  function viewScorecard() {
    const content = document.getElementById('scorecard-content');
    content.innerHTML = renderScorecard(Engine.getMatch());
    App.goTo('scorecard');
  }

  /* ────────────────────────────────────────────────────────────
     SCORECARD RENDERER (shared with result/history)
  ──────────────────────────────────────────────────────────── */
  function renderScorecard(match) {
    let html = '';

    match.innings.forEach((inn, idx) => {
      html += renderInningsCard(inn, idx + 1, match);
    });

    return html;
  }

  function renderInningsCard(inn, innNum, match) {
    const totalBalls = match.overs * 6;
    let html = '';

    // ── Batting ──
    const battedPlayers = inn.batsmen.filter(b => b.status !== 'yet');
    const yetToBat      = inn.batsmen.filter(b => b.status === 'yet');

    html += `<div class="sc-section">`;
    html += `<div class="sc-section-title">${innNum === 1 ? '1st' : '2nd'} Innings – ${inn.battingTeam} BATTING</div>`;
    html += `<table class="sc-table">
      <thead><tr>
        <th>Batter</th><th>R</th><th>B</th><th>4s</th><th>SR</th>
      </tr></thead><tbody>`;

    battedPlayers.forEach(b => {
      const sr = b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(0) : '–';
      const isCurrent = (b.status === 'batting');
      html += `<tr ${isCurrent ? 'class="batting-now"' : ''}>
        <td>
          <div>${b.name} ${isCurrent ? '<span class="not-out-badge">*</span>' : ''}</div>
          ${b.status === 'out' ? `<div class="dismiss-text">${b.dismissal}</div>` : ''}
        </td>
        <td class="out-runs">${b.runs}</td>
        <td>${b.balls}</td>
        <td>${b.fours}</td>
        <td>${sr}</td>
      </tr>`;
    });

    if (yetToBat.length) {
      html += `<tr><td colspan="5" class="dismiss-text" style="padding:6px 10px">Did not bat: ${yetToBat.map(b => b.name).join(', ')}</td></tr>`;
    }

    html += `</tbody></table>`;
    html += `<div class="extras-row">
      <span>Extras</span>
      <span>Wd: ${inn.extras.wides} &nbsp; NB: ${inn.extras.noballs} &nbsp; Total Extra: ${inn.extras.wides + inn.extras.noballs}</span>
    </div>`;
    html += `<div class="sc-total-row">
      <span>Total</span>
      <span class="sc-total-right">${inn.score}/${inn.wickets} (${Engine.oversDisplay(inn.balls)} ov)</span>
    </div>`;
    html += `</div>`;

    // ── Bowling ──
    const bowledPlayers = inn.bowlers.filter(b => b.balls > 0);
    if (bowledPlayers.length) {
      html += `<div class="sc-section">`;
      html += `<div class="sc-section-title">${inn.bowlingTeam} BOWLING</div>`;
      html += `<table class="sc-table">
        <thead><tr>
          <th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Eco</th>
        </tr></thead><tbody>`;

      bowledPlayers.forEach(b => {
        const overs = Engine.oversDisplay(b.balls);
        const eco   = b.balls > 0 ? ((b.runs / b.balls) * 6).toFixed(2) : '–';
        html += `<tr>
          <td>${b.name}</td>
          <td>${overs}</td>
          <td>${b.maidens}</td>
          <td>${b.runs}</td>
          <td><strong style="color:var(--danger)">${b.wickets}</strong></td>
          <td>${eco}</td>
        </tr>`;
      });

      html += `</tbody></table></div>`;
    }

    return html;
  }

  /* ────────────────────────────────────────────────────────────
     UI REFRESH – update scoreboard and live indicators
  ──────────────────────────────────────────────────────────── */
  function refresh() {
    const match = Engine.getMatch();
    if (!match) return;

    const inn     = Engine.current();
    if (!inn) return;

    const isSecond = Engine.isSecondInnings();
    const target   = Engine.target();

    // Score
    document.getElementById('sc-score').textContent    = inn.score;
    document.getElementById('sc-wickets').textContent  = inn.wickets;
    document.getElementById('sc-overs').textContent    = Engine.oversDisplay(inn.balls);
    document.getElementById('sc-crr').textContent      = Engine.crr(inn.score, inn.balls);
    document.getElementById('sc-batting-team').textContent = inn.battingTeam;
    document.getElementById('sc-bowling-team').textContent = inn.bowlingTeam;
    document.getElementById('sc-innings-label').textContent = isSecond ? '2nd Innings' : '1st Innings';

    // Target display for 2nd innings
    const targetEl = document.getElementById('sc-target-display');
    if (isSecond && target !== null) {
      const ballsUsed = inn.balls;
      const totalBalls = match.overs * 6;
      const ballsLeft  = totalBalls - ballsUsed;
      const need       = target - inn.score;
      document.getElementById('sc-target').textContent    = target;
      document.getElementById('sc-need').textContent      = Math.max(0, need);
      document.getElementById('sc-balls-left').textContent = Math.max(0, ballsLeft);
      document.getElementById('sc-rrr').textContent       = Engine.rrr(target, inn.score, ballsLeft);
      targetEl.style.display = '';
    } else {
      targetEl.style.display = 'none';
    }

    // Striker
    const striker = inn.strikerIdx !== null ? inn.batsmen[inn.strikerIdx] : null;
    const nonStr  = inn.nonStrikerIdx !== null ? inn.batsmen[inn.nonStrikerIdx] : null;

    if (striker) {
      document.getElementById('striker-name').textContent  = striker.name;
      document.getElementById('striker-stats').textContent = `${striker.runs} (${striker.balls})`;
    }
    if (nonStr) {
      document.getElementById('nonstriker-name').textContent  = nonStr.name;
      document.getElementById('nonstriker-stats').textContent = `${nonStr.runs} (${nonStr.balls})`;
    }

    // Bowler
    const bowler = inn.bowlerIdx !== null ? inn.bowlers[inn.bowlerIdx] : null;
    if (bowler) {
      document.getElementById('sc-bowler-name').textContent = bowler.name;
      document.getElementById('sc-bowler-stats').textContent =
        `${bowler.wickets}-${bowler.runs} (${Engine.oversDisplay(bowler.balls)})`;
    }

    // This over balls
    const overContainer = document.getElementById('this-over-balls');
    overContainer.innerHTML = inn.currentOver.map(b =>
      `<span class="ball-chip ${b.chipType}">${b.label}</span>`
    ).join('');
  }

  /* ────────────────────────────────────────────────────────────
     VISUAL FLASH
  ──────────────────────────────────────────────────────────── */
  function flashScore(type) {
    const el = document.getElementById('sc-score');
    el.style.transform = 'scale(1.12)';
    el.style.color = type === 'W' || type === '6out' ? 'var(--danger)' :
                     type === 4  ? 'var(--accent)' :
                     type === 'Wd' ? 'var(--wide)' :
                     type === 'Nb' ? 'var(--noball)' : 'var(--primary)';
    setTimeout(() => {
      el.style.transform = '';
      el.style.color = '';
    }, 300);
  }

  function esc(str) {
    return String(str).replace(/'/g, "\\'").replace(/"/g, '&quot;');
  }

  return {
    ball, undo, endInnings, refresh,
    viewScorecard, renderScorecard, renderInningsCard,
    _confirmEndInnings, _startSecondInnings,
    _selectNextBatsman, _selectNextBowler,
    _updateOpeningModal, _confirmOpeningModal,
  };
})();
