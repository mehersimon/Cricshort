/* ================================================================
   result.js – Match Result Screen for CricShort
================================================================ */

const Result = (() => {

  function render() {
    const match = Engine.getMatch();
    if (!match || !match.result) return;

    const { winner, margin } = match.result;
    document.getElementById('result-winner').textContent = `${winner} Won!`;
    document.getElementById('result-margin').textContent = margin;

    // Man of the Match
    const motm = Engine.calcMotm();
    if (motm) {
      document.getElementById('motm-name').textContent  = motm.name;
      document.getElementById('motm-team').textContent  = motm.team;
      let stats = [];
      if (motm.runs > 0)    stats.push(`${motm.runs} Runs`);
      if (motm.wickets > 0) stats.push(`${motm.wickets} Wkts`);
      document.getElementById('motm-stats').textContent = stats.join(' | ') || 'Top Performer';
    }

    // Full scorecard
    const scEl = document.getElementById('result-scorecard');
    scEl.innerHTML = Scorer.renderScorecard(match);

    // Confetti
    launchConfetti();
  }

  function printScorecard() {
    window.print();
  }

  function launchConfetti() {
    const area = document.getElementById('confetti-area');
    area.innerHTML = '';
    const colors = ['#00e676','#ffd600','#29b6f6','#e040fb','#ff3d3d','#ff9800'];
    for (let i = 0; i < 60; i++) {
      const piece = document.createElement('div');
      piece.className = 'confetti-piece';
      piece.style.cssText = `
        left: ${Math.random() * 100}%;
        top: -20px;
        background: ${colors[Math.floor(Math.random() * colors.length)]};
        animation-delay: ${Math.random() * 2}s;
        animation-duration: ${2 + Math.random() * 2}s;
        border-radius: ${Math.random() > 0.5 ? '50%' : '2px'};
        width: ${6 + Math.random() * 8}px;
        height: ${6 + Math.random() * 8}px;
      `;
      area.appendChild(piece);
    }
  }

  return { render, printScorecard };
})();
