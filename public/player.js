let ws = null;
let myId = null;
let myName = '';
let myCards = [];
let rushTimer = null;

const joinScreen = document.getElementById('joinScreen');
const gameScreen = document.getElementById('gameScreen');
const joinBtn = document.getElementById('joinBtn');
const playerNameInput = document.getElementById('playerName');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const playerNameDisplay = document.getElementById('playerNameDisplay');
const handCountEl = document.getElementById('handCount');
const handCardsEl = document.getElementById('handCards');
const playedCardsEl = document.getElementById('playedCards');
const sortBtn = document.getElementById('sortBtn');
const newRoundBtn = document.getElementById('newRoundBtn');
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
    case 'joined':
      myId = msg.playerId;
      myName = msg.name;
      joinScreen.classList.add('hidden');
      gameScreen.classList.remove('hidden');
      playerNameDisplay.textContent = myName;
      break;

    case 'deal':
      myCards = msg.cards;
      renderHand();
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

    case 'playerList':
      console.log('玩家列表:', msg.players);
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

function renderHand() {
  handCountEl.textContent = myCards.length;
  if (myCards.length === 0) {
    handCardsEl.innerHTML = '<p class="empty-tip">等待发牌...</p>';
    return;
  }
  handCardsEl.innerHTML = '';
  myCards.forEach(card => {
    const cardEl = createCardElement(card, true);
    cardEl.onclick = () => playCard(card);
    handCardsEl.appendChild(cardEl);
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
    wrap.appendChild(createCardElement(item.card, false));
    playedCardsEl.appendChild(wrap);
  });
  playedCardsEl.scrollTop = playedCardsEl.scrollHeight;
}

function createCardElement(card, interactive) {
  const el = document.createElement('div');
  const isRed = card.suit === '♥' || card.suit === '♦';
  el.className = `card ${isRed ? 'card-red' : 'card-black'} ${interactive ? 'card-clickable' : ''}`;
  el.innerHTML = `
    <div class="card-rank">${card.rank}</div>
    <div class="card-suit">${card.suit}</div>
  `;
  return el;
}

function playCard(card) {
  ws.send(JSON.stringify({ type: 'playCard', cardId: card.id }));
}

function flashNewPlay(card, playerName) {
  playedCardsEl.querySelectorAll('.card').forEach(el => el.classList.remove('flash'));
  const lastCard = playedCardsEl.querySelector('.played-item:last-child .card');
  if (lastCard) {
    lastCard.classList.add('flash');
    setTimeout(() => lastCard.classList.remove('flash'), 600);
  }
}

function addChatMessage(msg) {
  const isSelf = msg.playerId === myId;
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

joinBtn.onclick = () => {
  const name = playerNameInput.value.trim() || `玩家${Math.floor(Math.random() * 1000)}`;
  ws.send(JSON.stringify({ type: 'joinPlayer', name }));
};

playerNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinBtn.click();
});

sortBtn.onclick = () => {
  ws.send(JSON.stringify({ type: 'sortHand' }));
};

newRoundBtn.onclick = () => {
  ws.send(JSON.stringify({ type: 'newRound' }));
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
