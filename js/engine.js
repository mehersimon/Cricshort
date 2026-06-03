/* ================================================================
   engine.js – Cricket Scoring Engine for CricShort
   All game state and business logic lives here.
   KEY RULE: 6 = OUT (no runs added, wicket counted)
================================================================ */

const Engine = (() => {

  /* ── Internal state ── */
  let match = null;        // full match object (persisted to DB)

  /* ────────────────────────────────────────────────────────────
     DATA STRUCTURES
  ──────────────────────────────────────────────────────────── */

  /* Create a fresh batsman record */
  function makeBatsman(name, index) {
    return {
      name,
      index,           // position in team's player list
      runs: 0,
      balls: 0,
      fours: 0,
      status: 'yet',   // 'yet' | 'batting' | 'out'
      dismissal: '',   // e.g. "Bowled – Ravi (over 3.2)"
    };
  }

  /* Create a fresh bowler record */
  function makeBowler(name, index) {
    return {
      name,
      index,
      balls: 0,        // legal deliveries (excludes wides/noballs)
      runs: 0,         // runs conceded (incl. extras off their bowl)
      wickets: 0,
      maidenCheck: 0,  // runs in current over (to detect maiden)
      maidens: 0,
    };
  }

  /* Create an innings object */
  function makeInnings(battingTeam, bowlingTeam) {
    return {
      battingTeam,
      bowlingTeam,
      score: 0,
      wickets: 0,
      balls: 0,         // legal deliveries faced
      extras: { wides: 0, noballs: 0 },
      overHistory: [],  // array of completed overs (each = array of ball objects)
      currentOver: [],  // balls in the live over
      ballLog: [],      // every ball ever (for undo)
      batsmen: [],      // list of makeBatsman objects for this innings
      bowlers: [],      // list of makeBowler objects for this innings
      strikerIdx: null, // index into batsmen[]
      nonStrikerIdx: null,
      bowlerIdx: null,
      allOut: false,
      completed: false,
    };
  }

  /* ────────────────────────────────────────────────────────────
     SETUP
  ──────────────────────────────────────────────────────────── */

  function newMatch(config) {
    const id = 'match_' + Date.now();
    match = {
      id,
      date: Date.now(),
      tournament : config.tournament  || '',
      matchName  : config.matchName   || '',
      teamA      : config.teamA,
      teamB      : config.teamB,
      teamAPlayers: config.teamAPlayers,
      teamBPlayers: config.teamBPlayers,
      overs      : config.overs,
      playersPerTeam: config.playersPerTeam,
      restrictConsec: config.restrictConsec,
      tossWinner : config.tossWinner,
      tossDecision: config.tossDecision,
      battingFirst: config.battingFirst,
      bowlingFirst: config.bowlingFirst,
      innings    : [],
      currentInnings: 0,    // 0 = first, 1 = second
      target     : null,
      result     : null,    // filled after match ends
      completed  : false,
    };
    return match;
  }

  /* Initialise an innings with opening players */
  function startInnings(battingTeam, bowlingTeam, battingPlayers, bowlingPlayers, strikerName, nonStrikerName, bowlerName) {
    const inn = makeInnings(battingTeam, bowlingTeam);

    // Create batsmen in order (first two are the openers)
    battingPlayers.forEach((name, i) => {
      const b = makeBatsman(name, i);
      if (name === strikerName)    b.status = 'batting';
      else if (name === nonStrikerName) b.status = 'batting';
      else                         b.status = 'yet';
      inn.batsmen.push(b);
    });

    // Bowlers
    bowlingPlayers.forEach((name, i) => inn.bowlers.push(makeBowler(name, i)));

    // Set active indices
    inn.strikerIdx    = inn.batsmen.findIndex(b => b.name === strikerName);
    inn.nonStrikerIdx = inn.batsmen.findIndex(b => b.name === nonStrikerName);
    inn.bowlerIdx     = inn.bowlers.findIndex(b => b.name === bowlerName);

    match.innings.push(inn);
    return inn;
  }

  /* ────────────────────────────────────────────────────────────
     CURRENT INNINGS ACCESSOR
  ──────────────────────────────────────────────────────────── */

  function current() { return match.innings[match.currentInnings]; }

  /* ────────────────────────────────────────────────────────────
     BALL PROCESSING (THE HEART OF THE ENGINE)
  ──────────────────────────────────────────────────────────── */

  /*
    ballType values:
      0,1,2,3,4  – runs scored
      'W'        – wicket (normal)
      'Wd'       – wide
      'Nb'       – no ball
      '6out'     – 6 hit → OUT (core rule)
  */
  function recordBall(ballType) {
    const inn = current();
    if (inn.completed) return { status: 'innings_over' };

    const snapshot = deepClone(inn);   // for undo

    let runs     = 0;
    let isWicket = false;
    let isLegal  = true;  // counts as a delivery
    let extra    = 0;     // runs added as extras
    let chipType = '';    // visual

    /* ── Parse ball type ── */
    if (ballType === 'Wd') {
      runs = 0; extra = 1; isLegal = false; chipType = 'wide';
      inn.extras.wides += 1;
    } else if (ballType === 'Nb') {
      runs = 0; extra = 1; isLegal = false; chipType = 'noball';
      inn.extras.noballs += 1;
    } else if (ballType === 'W') {
      isWicket = true; isLegal = true; chipType = 'wicket';
    } else if (ballType === '6out') {
      /* KEY RULE: 6 = OUT, zero runs */
      isWicket = true; isLegal = true; chipType = 'sixout';
    } else {
      runs = Number(ballType);
      if      (runs === 0) chipType = 'dot';
      else if (runs === 4) chipType = 'run4';
      else                 chipType = 'run' + runs;
    }

    /* ── Update totals ── */
    inn.score += runs + extra;

    const bowler = inn.bowlers[inn.bowlerIdx];
    bowler.runs += runs + extra;
    bowler.maidenCheck += runs + extra;

    if (runs === 4) {
      inn.batsmen[inn.strikerIdx].fours += 1;
    }

    if (isLegal) {
      inn.balls += 1;
      bowler.balls += 1;
      inn.batsmen[inn.strikerIdx].balls += 1;
      if (!isWicket) {
        inn.batsmen[inn.strikerIdx].runs += runs;
      }
    }

    /* ── Build ball record ── */
    const overNum  = Math.floor(inn.balls / 6);  // re-calc after legal ball added
    const ballNum  = isLegal ? (bowler.balls % 6 === 0 ? 6 : bowler.balls % 6) : '?';

    const ballRecord = {
      type    : ballType,
      runs,
      extra,
      isWicket,
      isLegal,
      chipType,
      snapshot,                         // full copy before this ball (undo)
      strikerIdx   : inn.strikerIdx,
      nonStrikerIdx: inn.nonStrikerIdx,
      bowlerIdx    : inn.bowlerIdx,
      overNum      : Math.floor((inn.balls - (isLegal ? 0 : 0)) / 6),
    };
    inn.ballLog.push(ballRecord);
    if (isLegal || ballType === 'Wd' || ballType === 'Nb') {
      inn.currentOver.push({ chipType, label: chipLabel(ballType, runs, extra) });
    }

    /* ── Strike rotation ── */
    if (isLegal && !isWicket) {
      if (runs === 1 || runs === 3) {
        swapStrike(inn);
      }
    }

    /* ── Wicket handling ── */
    let needNextBatsman  = false;
    let dismissalReason  = '';

    if (isWicket) {
      inn.wickets += 1;
      dismissalReason = ballType === '6out' ? 'Hit Over Boundary (Six=Out)' : 'Wicket';
      const striker = inn.batsmen[inn.strikerIdx];
      striker.status    = 'out';
      striker.dismissal = dismissalReason;

      // Check all out (need one non-striker remaining, so wickets = players - 1)
      if (inn.wickets >= match.playersPerTeam - 1) {
        inn.allOut = true;
      } else {
        needNextBatsman = true;
      }
    }

    /* ── Over completion ── */
    let overComplete = false;
    if (isLegal && inn.balls % 6 === 0 && inn.balls > 0) {
      overComplete = true;

      // Check maiden
      if (bowler.maidenCheck === 0) bowler.maidens += 1;
      bowler.maidenCheck = 0;

      // Move current over to history
      inn.overHistory.push([...inn.currentOver]);
      inn.currentOver = [];
    }

    /* ── Check innings end ── */
    const totalOvers  = match.overs;
    const oversPlayed = inn.balls / 6;
    const inningsOver = inn.allOut || (inn.balls >= totalOvers * 6);

    /* ── Check target reached (2nd innings) ── */
    let matchWon = false;
    if (match.currentInnings === 1 && match.target !== null) {
      if (inn.score >= match.target) {
        matchWon = true;
      }
    }

    return {
      status        : 'ok',
      isWicket,
      needNextBatsman: needNextBatsman && !inn.allOut,
      overComplete  : overComplete && !inningsOver,
      inningsOver   : inningsOver || matchWon,
      matchWon,
      chipType,
      runs,
      extra,
    };
  }

  /* ────────────────────────────────────────────────────────────
     HELPERS
  ──────────────────────────────────────────────────────────── */

  function swapStrike(inn) {
    const tmp = inn.strikerIdx;
    inn.strikerIdx    = inn.nonStrikerIdx;
    inn.nonStrikerIdx = tmp;
  }

  function endOfOverSwap(inn) {
    swapStrike(inn);
  }

  function chipLabel(type, runs, extra) {
    if (type === 'Wd')    return 'Wd';
    if (type === 'Nb')    return 'Nb';
    if (type === 'W')     return 'W';
    if (type === '6out')  return '6!';
    if (runs === 0)       return '•';
    return String(runs);
  }

  /* Set the next batsman after a wicket */
  function setNextBatsman(playerName) {
    const inn   = current();
    const idx   = inn.batsmen.findIndex(b => b.name === playerName);
    if (idx === -1) return;
    inn.batsmen[idx].status = 'batting';
    inn.strikerIdx = idx;
  }

  /* Set next bowler after an over */
  function setNextBowler(playerName) {
    const inn = current();
    let idx = inn.bowlers.findIndex(b => b.name === playerName);
    if (idx === -1) return;
    inn.bowlerIdx = idx;

    // Do end-of-over strike swap
    endOfOverSwap(inn);
  }

  /* ────────────────────────────────────────────────────────────
     UNDO LAST BALL
  ──────────────────────────────────────────────────────────── */

  function undoLastBall() {
    const inn = current();
    if (!inn.ballLog.length) return false;

    const last    = inn.ballLog.pop();
    const restored = last.snapshot;

    // Copy snapshot fields back onto current innings object
    Object.assign(inn, deepClone(restored));
    // Restore inner arrays properly
    inn.batsmen      = deepClone(restored.batsmen);
    inn.bowlers      = deepClone(restored.bowlers);
    inn.currentOver  = deepClone(restored.currentOver);
    inn.overHistory  = deepClone(restored.overHistory);
    inn.extras       = deepClone(restored.extras);
    inn.ballLog      = inn.ballLog;   // already popped

    return true;
  }

  /* ────────────────────────────────────────────────────────────
     INNINGS TRANSITION
  ──────────────────────────────────────────────────────────── */

  function completeInnings() {
    const inn    = current();
    inn.completed = true;
    match.target  = inn.score + 1;   // target for 2nd innings
  }

  /* Begin second innings */
  function startSecondInnings(battingPlayers, bowlingPlayers, strikerName, nonStrikerName, bowlerName) {
    match.currentInnings = 1;
    const battingTeam  = match.battingFirst === match.teamA ? match.teamB : match.teamA;
    const bowlingTeam  = match.battingFirst === match.teamA ? match.teamA : match.teamB;
    startInnings(battingTeam, bowlingTeam, battingPlayers, bowlingPlayers, strikerName, nonStrikerName, bowlerName);
  }

  /* ────────────────────────────────────────────────────────────
     MATCH RESULT
  ──────────────────────────────────────────────────────────── */

  function calcResult() {
    const inn1 = match.innings[0];
    const inn2 = match.innings[1];

    let winner = '', margin = '';
    const score1 = inn1.score;
    const score2 = inn2 ? inn2.score : 0;

    if (!inn2 || score2 < match.target) {
      // First innings team won (or second innings team failed to chase)
      const team1 = inn1.battingTeam;
      const runsBy = match.target ? match.target - 1 - score2 : score1;
      winner = team1;
      margin = `by ${runsBy} run${runsBy !== 1 ? 's' : ''}`;
    } else {
      // Second innings team reached target
      const team2 = inn2.battingTeam;
      const wicketsRemaining = match.playersPerTeam - 1 - inn2.wickets;
      winner = team2;
      margin = `by ${wicketsRemaining} wicket${wicketsRemaining !== 1 ? 's' : ''}`;
    }

    match.result   = { winner, margin };
    match.completed = true;
    return match.result;
  }

  /* ────────────────────────────────────────────────────────────
     MAN OF THE MATCH
  ──────────────────────────────────────────────────────────── */

  function calcMotm() {
    // Collect all players' stats across both innings
    const players = {};

    match.innings.forEach((inn, innIdx) => {
      inn.batsmen.forEach(b => {
        const key = b.name;
        if (!players[key]) players[key] = { name: b.name, team: inn.battingTeam, runs: 0, wickets: 0, ballsBowled: 0, runsConceded: 0 };
        players[key].runs += b.runs;
      });
      inn.bowlers.forEach(bl => {
        const key = bl.name;
        if (!players[key]) players[key] = { name: bl.name, team: inn.bowlingTeam, runs: 0, wickets: 0, ballsBowled: 0, runsConceded: 0 };
        players[key].wickets      += bl.wickets;
        players[key].ballsBowled  += bl.balls;
        players[key].runsConceded += bl.runs;
      });
    });

    // Score formula: runs + wickets*20 + economy bonus
    let best = null, bestScore = -1;
    Object.values(players).forEach(p => {
      let score = p.runs;
      score += p.wickets * 20;
      // Economy bonus: if bowled at least 6 balls and economy < 6
      if (p.ballsBowled >= 6) {
        const eco = (p.runsConceded / p.ballsBowled) * 6;
        if (eco < 6) score += (6 - eco) * 3;
      }
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    });

    return best;
  }

  /* ────────────────────────────────────────────────────────────
     DISPLAY HELPERS
  ──────────────────────────────────────────────────────────── */

  function oversDisplay(balls) {
    const ov = Math.floor(balls / 6);
    const bl = balls % 6;
    return `${ov}.${bl}`;
  }

  function crr(score, balls) {
    if (balls === 0) return '0.00';
    return ((score / balls) * 6).toFixed(2);
  }

  function rrr(target, score, ballsRemaining) {
    const need = target - score;
    if (ballsRemaining <= 0 || need <= 0) return '0.00';
    return ((need / ballsRemaining) * 6).toFixed(2);
  }

  function getAvailableBatsmen(inn) {
    return inn.batsmen.filter(b => b.status === 'yet');
  }

  function getAvailableBowlers(inn, restrictConsec, lastBowlerName) {
    return inn.bowlers.filter(b => {
      if (restrictConsec && b.name === lastBowlerName) return false;
      return true;
    });
  }

  function getLastBowlerName() {
    const inn = current();
    if (!inn.overHistory.length) return null;
    const log = inn.ballLog;
    // Find last legal ball before this over began
    for (let i = log.length - 1; i >= 0; i--) {
      if (log[i].isLegal) return inn.bowlers[log[i].bowlerIdx].name;
    }
    return null;
  }

  /* Deep clone (simple JSON-based; sufficient for our data) */
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* ────────────────────────────────────────────────────────────
     PUBLIC API
  ──────────────────────────────────────────────────────────── */
  return {
    newMatch,
    startInnings,
    startSecondInnings,
    recordBall,
    setNextBatsman,
    setNextBowler,
    endOfOverSwap,
    undoLastBall,
    completeInnings,
    calcResult,
    calcMotm,
    getAvailableBatsmen,
    getAvailableBowlers,
    getLastBowlerName,
    oversDisplay,
    crr,
    rrr,
    deepClone,

    /* Accessors */
    getMatch  : () => match,
    setMatch  : (m) => { match = m; },
    current,
    currentInningsNum: () => match ? match.currentInnings : 0,
    isSecondInnings   : () => match ? match.currentInnings === 1 : false,
    target    : () => match ? match.target : null,
  };
})();
