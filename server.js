const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3000;
const RUSH_PHASE_DURATION = 15;

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank, id: `${suit}${rank}` });
    }
  }
  return deck;
}

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const players = new Map();
let host = null;
let playedCards = [];
let playerOrder = [];
let rushPhaseActive = false;
let rushPhasePlayersPlayed = new Set();
let rushPhaseTimer = null;

function send(ws, type, data) {
  ws.send(JSON.stringify({ type, ...data }));
}

function broadcast(type, data, excludeWs) {
  const msg = JSON.stringify({ type, ...data });
  wss.clients.forEach(client => {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

function broadcastPlayerList() {
  const list = playerOrder.map(id => {
    const p = players.get(id);
    return { id, name: p.name, cardCount: p.cards.length, online: true };
  });
  broadcast('playerList', { players: list });
}

function startRushPhase() {
  if (rushPhaseTimer) clearTimeout(rushPhaseTimer);
  rushPhaseActive = true;
  rushPhasePlayersPlayed = new Set();
  broadcast('rushPhaseStart', { duration: RUSH_PHASE_DURATION });
  rushPhaseTimer = setTimeout(() => {
    rushPhaseActive = false;
    playerOrder.forEach(id => {
      if (rushPhasePlayersPlayed.has(id)) return;
      const player = players.get(id);
      if (!player || player.cards.length === 0) return;
      const randomIndex = Math.floor(Math.random() * player.cards.length);
      const [card] = player.cards.splice(randomIndex, 1);
      playedCards.push({ card, playerId: id, playerName: player.name, time: Date.now(), auto: true });
      send(player.ws, 'deal', { cards: player.cards });
      broadcast('playedCards', { cards: playedCards });
      broadcast('newPlay', { card, playerId: id, playerName: player.name, auto: true });
    });
    broadcast('rushPhaseEnd', {});
    broadcastPlayerList();
    rushPhaseTimer = null;
  }, RUSH_PHASE_DURATION * 1000);
}

function stopRushPhase() {
  if (rushPhaseTimer) clearTimeout(rushPhaseTimer);
  rushPhaseActive = false;
  rushPhaseTimer = null;
  rushPhasePlayersPlayed = new Set();
  broadcast('rushPhaseEnd', {});
}

function dealCards(playerCount, cardsPerPlayer) {
  stopRushPhase();
  const shuffled = shuffle(createDeck());
  const hands = {};
  for (let i = 0; i < playerCount; i++) {
    hands[playerOrder[i]] = shuffled.splice(0, cardsPerPlayer);
  }
  playerOrder.forEach(id => {
    const p = players.get(id);
    p.cards = hands[id] || [];
    send(p.ws, 'deal', { cards: p.cards });
  });
  playedCards = [];
  broadcast('playedCards', { cards: [] });
  broadcastPlayerList();
  startRushPhase();
}

function sortCards(cards) {
  return cards.sort((a, b) => {
    const rankOrder = { 'A': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'J': 11, 'Q': 12, 'K': 13 };
    const suitOrder = { '♠': 0, '♥': 1, '♦': 2, '♣': 3 };
    if (suitOrder[a.suit] !== suitOrder[b.suit]) return suitOrder[a.suit] - suitOrder[b.suit];
    return rankOrder[a.rank] - rankOrder[b.rank];
  });
}

const server = http.createServer((req, res) => {
  let filePath = req.url === '/' ? '/host.html' : req.url;
  filePath = path.join(__dirname, 'public', filePath);
  const ext = path.extname(filePath);
  const contentType = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript' }[ext] || 'text/plain';
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    }
  });
});

const wss = new WebSocket.Server({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let playerId = null;

  ws.on('message', (message) => {
    const msg = JSON.parse(message.toString());

    if (msg.type === 'joinHost') {
      if (host) {
        send(ws, 'error', { message: '已有房主' });
        return;
      }
      host = ws;
      send(ws, 'hostConnected', { message: '已连接为房主' });
      return;
    }

    if (msg.type === 'joinPlayer') {
      const name = msg.name || `玩家${playerOrder.length + 1}`;
      playerId = 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      players.set(playerId, { ws, name, cards: [] });
      playerOrder.push(playerId);
      send(ws, 'joined', { playerId, name });
      broadcastPlayerList();
      send(ws, 'playedCards', { cards: playedCards });
      if (rushPhaseActive) {
        send(ws, 'rushPhaseStart', { duration: RUSH_PHASE_DURATION });
      }
      return;
    }

    if (msg.type === 'deal' && ws === host) {
      const playerCount = Math.min(msg.playerCount || playerOrder.length, playerOrder.length);
      const cardsPerPlayer = msg.cardsPerPlayer || 5;
      dealCards(playerCount, cardsPerPlayer);
      return;
    }

    if (msg.type === 'playCard') {
      if (!playerId || !players.has(playerId)) return;
      const player = players.get(playerId);
      const cardIndex = player.cards.findIndex(c => c.id === msg.cardId);
      if (cardIndex === -1) return;
      const [card] = player.cards.splice(cardIndex, 1);
      playedCards.push({ card, playerId, playerName: player.name, time: Date.now(), auto: false });
      if (rushPhaseActive) {
        rushPhasePlayersPlayed.add(playerId);
      }
      send(ws, 'deal', { cards: player.cards });
      broadcast('playedCards', { cards: playedCards });
      broadcast('newPlay', { card, playerId, playerName: player.name, auto: false });
      broadcastPlayerList();
      return;
    }

    if (msg.type === 'sortHand') {
      if (!playerId || !players.has(playerId)) return;
      const player = players.get(playerId);
      player.cards = sortCards(player.cards);
      send(ws, 'deal', { cards: player.cards });
      return;
    }

    if (msg.type === 'newRound' && ws === host) {
      stopRushPhase();
      playedCards = [];
      broadcast('clearPlayed', {});
      return;
    }

    if (msg.type === 'newGame' && ws === host) {
      stopRushPhase();
      playedCards = [];
      players.forEach(p => {
        p.cards = [];
        send(p.ws, 'deal', { cards: [] });
      });
      broadcast('clearPlayed', {});
      broadcastPlayerList();
      return;
    }

    if (msg.type === 'chat') {
      if (ws === host) {
        broadcast('chat', { playerId: 'host', playerName: '房主', message: msg.message, time: Date.now() });
      } else if (playerId) {
        const player = players.get(playerId);
        broadcast('chat', { playerId, playerName: player.name, message: msg.message, time: Date.now() });
      }
      return;
    }
  });

  ws.on('close', () => {
    if (ws === host) {
      host = null;
      broadcast('hostDisconnected', {});
    }
    if (playerId) {
      players.delete(playerId);
      playerOrder = playerOrder.filter(id => id !== playerId);
      broadcastPlayerList();
    }
  });
});

server.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
  console.log(`房主页面: http://localhost:${PORT}/host.html`);
  console.log(`玩家页面: http://localhost:${PORT}/player.html`);
});
