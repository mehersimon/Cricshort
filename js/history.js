/* ================================================================
   history.js – Match History Screen for CricShort
================================================================ */

const History = (() => {

  let _allMatches  = [];
  let _currentId   = null;

  async function load() {
    _allMatches = await DB.getAllMatches();
    render(_allMatches);
  }

  function render(matches) {
    const list = document.getElementById('history-list');
    if (!matches.length) {
      list.innerHTML = '<div class="history-empty">🏏 No matches yet.<br>Start a new match!</div>';
      return;
    }

    list.innerHTML = matches.map(m => {
      const dateStr  = new Date(m.date).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
      const teamsStr = `${m.teamA} vs ${m.teamB}`;
      const resultStr = m.result ? `${m.result.winner} won ${m.result.margin}` : 'In Progress';
      const nameStr  = m.matchName || m.tournament || 'Match';
      return `
        <div class="history-item" onclick="History.openMatch('${m.id}')">
          <div class="history-match-name">${escHtml(nameStr)}</div>
          <div class="history-teams">🏏 ${escHtml(teamsStr)}</div>
          <div class="history-result">${escHtml(resultStr)}</div>
          <div class="history-date">📅 ${dateStr}</div>
        </div>
      `;
    }).join('');
  }

  function search(query) {
    const q = query.toLowerCase();
    const filtered = _allMatches.filter(m =>
      (m.teamA || '').toLowerCase().includes(q) ||
      (m.teamB || '').toLowerCase().includes(q) ||
      (m.matchName || '').toLowerCase().includes(q) ||
      (m.tournament || '').toLowerCase().includes(q)
    );
    render(filtered);
  }

  async function openMatch(id) {
    _currentId = id;
    const match = await DB.getMatch(id);
    if (!match) { App.toast('Match not found'); return; }

    document.getElementById('hd-title').textContent = match.matchName || match.tournament || 'Match Summary';

    const content = document.getElementById('history-detail-content');
    content.innerHTML = '';

    // Result banner
    if (match.result) {
      content.innerHTML += `
        <div style="background:rgba(0,230,118,0.08);border:1px solid rgba(0,230,118,0.2);border-radius:12px;padding:16px;margin:12px;text-align:center">
          <div style="font-size:32px">🏆</div>
          <div style="font-family:'Barlow Condensed',sans-serif;font-size:22px;font-weight:800;color:var(--primary)">${escHtml(match.result.winner)} Won</div>
          <div style="color:var(--text2);font-size:14px">${escHtml(match.result.margin)}</div>
        </div>
      `;
    }

    // Scorecard
    // Temporarily load match into engine to use renderScorecard
    const prevMatch = Engine.getMatch();
    Engine.setMatch(match);
    content.innerHTML += `<div class="scorecard-content" style="padding:0 12px 12px">${Scorer.renderScorecard(match)}</div>`;
    Engine.setMatch(prevMatch);

    App.goTo('history-detail');
  }

  async function deleteCurrentMatch() {
    if (!_currentId) return;
    await DB.deleteMatch(_currentId);
    _currentId = null;
    App.toast('Match deleted');
    App.goTo('history');
    load();
  }

  function printCurrentMatch() {
    window.print();
  }

  function escHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  return { load, search, openMatch, deleteCurrentMatch, printCurrentMatch };
})();
