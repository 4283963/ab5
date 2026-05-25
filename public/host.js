let ws = null;
let rushTimer = null;

const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const dealBtn = document.getElementById('dealBtn');
const clearBtn = document.getElementById('clearBtn');
const newGameBtn = document.getElementById('newGameBtn');
const playerCountInput = document.getElementById('playerCount');
const cardsPerPlayerInput = document.getElementById('cardsPerPlayer');
const playerListEl = document.getElementById('playerList');
const playedCardsEl = document.getElementById('playedCards');
const chatInput = document.getElementById('chatInput');
const chatSendBtn = document.getElementById('chatSendBtn');
const chatMessagesEl = document.getElementById('chatMessages');
const rushOverlay = document.getElementById('rushOverlay');
const rushTimerEl = document.getElementById('rushTimer');

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${protocol}://${location.host}/ws`);

  ws.onopen = () => {
    statusDot.className = 'dot dot-connected';
    statusText.textContent = '已连接';
    ws.send(JSON.stringify({ type: 'joinHost' }));
  };

  ws.onclose = () => {
    statusDot.className = 'dot dot-disconnected';
    statusText.textContent = '断开连接';
    setTimeout(connect, 2000);
  };

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    handleMessage(msg);
  };

  ws.onerror = () => {
    statusDot.className = 'dot dot-disconnected';
    statusText.textContent = '连接错误';
  };
}

function handleMessage(msg) {
  switch (msg.type) {
    case 'hostConnected':
      console.log('房主已连接:', msg.message);
      break;

    case 'playerList':
      renderPlayerList(msg.players);
      playerCountInput.value = msg.players.length || 4;
      break;

    case 'playedCards':
      renderPlayedCards(msg.cards);
      break;

    case 'newPlay':
      flashNewPlay(msg.card, msg.playerName);
      break;

    case 'clearPlayed':
      playedCardsEl.innerHTML = '<p class="empty-tip">暂无出牌</p>';
      break;

    case 'chat':
      addChatMessage(msg);
      break;

    case 'rushPhaseStart':
      startRushCountdown(msg.duration);
      break;

    case 'rushPhaseEnd':
      stopRushCountdown();
      break;

    case 'error':
      alert(msg.message);
      break;
  }
}

function renderPlayerList(players) {
  if (!players || players.length === 0) {
    playerListEl.innerHTML = '<p class="empty-tip">等待玩家加入...</p>';
    return;
  }
  playerListEl.innerHTML = '';
  players.forEach(p => {
    const el = document.createElement('div');
    el.className = 'player-item';
    el.innerHTML = `
      <span class="player-name">${escapeHtml(p.name)}</span>
      <span class="player-cards">🃏 ${p.cardCount} 张</span>
    `;
    playerListEl.appendChild(el);
  });
}

function renderPlayedCards(cards) {
  if (!cards || cards.length === 0) {
    playedCardsEl.innerHTML = '<p class="empty-tip">暂无出牌</p>';
    return;
  }
  playedCardsEl.innerHTML = '';
  cards.forEach(item => {
    const wrap = document.createElement('div');
    wrap.className = 'played-item';
    wrap.innerHTML = `<span class="player-tag">${item.playerName}</span>`;
    wrap.appendChild(createCardElement(item.card));
    playedCardsEl.appendChild(wrap);
  });
  playedCardsEl.scrollTop = playedCardsEl.scrollHeight;
}

function createCardElement(card) {
  const el = document.createElement('div');
  const isRed = card.suit === '♥' || card.suit === '♦';
  el.className = `card ${isRed ? 'card-red' : 'card-black'}`;
  el.innerHTML = `
    <div class="card-rank">${card.rank}</div>
    <div class="card-suit">${card.suit}</div>
  `;
  return el;
}

function flashNewPlay() {
  const lastCard = playedCardsEl.querySelector('.played-item:last-child .card');
  if (lastCard) {
    lastCard.classList.add('flash');
    setTimeout(() => lastCard.classList.remove('flash'), 600);
  }
}

function addChatMessage(msg) {
  const isSelf = msg.playerName === '房主';
  const el = document.createElement('div');
  el.className = `chat-msg ${isSelf ? 'chat-self' : 'chat-other'}`;
  el.innerHTML = `<span class="chat-name">${msg.playerName}:</span><span class="chat-text">${escapeHtml(msg.message)}</span>`;
  chatMessagesEl.appendChild(el);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function startRushCountdown(duration) {
  stopRushCountdown();
  let remaining = duration;
  rushTimerEl.textContent = remaining;
  rushOverlay.classList.remove('hidden');
  rushTimer = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      stopRushCountdown();
      return;
    }
    rushTimerEl.textContent = remaining;
  }, 1000);
}

function stopRushCountdown() {
  if (rushTimer) {
    clearInterval(rushTimer);
    rushTimer = null;
  }
  rushOverlay.classList.add('hidden');
}

dealBtn.onclick = () => {
  const pc = parseInt(playerCountInput.value) || 4;
  const cpc = parseInt(cardsPerPlayerInput.value) || 5;
  ws.send(JSON.stringify({ type: 'deal', playerCount: pc, cardsPerPlayer: cpc }));
};

clearBtn.onclick = () => {
  ws.send(JSON.stringify({ type: 'newRound' }));
};

newGameBtn.onclick = () => {
  ws.send(JSON.stringify({ type: 'newGame' }));
};

chatSendBtn.onclick = () => {
  const msg = chatInput.value.trim();
  if (!msg) return;
  ws.send(JSON.stringify({ type: 'chat', message: msg }));
  chatInput.value = '';
};

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') chatSendBtn.click();
});

connect();
