const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));

const rooms = new Map();
const code = () => crypto.randomBytes(3).toString("hex").toUpperCase();

function publicState(room) {
  return {
    code: room.code,
    limit: room.limit,
    status: room.status,
    players: room.players.map(p => ({
      id: p.id, name: p.name, alive: p.alive,
      connected: p.connected
    })),
    currentPlayerId: room.currentPlayerId,
    totalMs: room.totalMs,
    winnerId: room.winnerId
  };
}
function hostState(room) {
  return {
    ...publicState(room),
    liveTotalMs: room.totalMs + (room.turnStartedAt ? Date.now() - room.turnStartedAt : 0)
  };
}
function broadcast(room) {
  io.to(room.code).emit("state", publicState(room));
  if (room.hostSocket) io.to(room.hostSocket).emit("hostState", hostState(room));
}
function current(room) {
  return room.players.find(p => p.id === room.currentPlayerId && p.alive);
}
function startTurn(room) {
  const next = room.players.find(p => p.alive && p.connected && !room.playedThisRound.has(p.id));
  if (!next) {
    room.status = "finished";
    room.currentPlayerId = null;
    room.turnStartedAt = null;
    room.winnerId = room.players.find(p => p.alive)?.id || null;
    broadcast(room);
    return;
  }
  room.currentPlayerId = next.id;
  room.turnStartedAt = Date.now();
  room.status = "playing";
  broadcast(room);
  scheduleLimitCheck(room);
}
function scheduleLimitCheck(room) {
  const expectedCode = room.code;
  const expectedPlayer = room.currentPlayerId;
  const remaining = room.limit * 1000 - room.totalMs;
  setTimeout(() => {
    const r = rooms.get(expectedCode);
    if (!r || r.status !== "playing" || r.currentPlayerId !== expectedPlayer) return;
    const elapsed = r.totalMs + (Date.now() - r.turnStartedAt);
    if (elapsed >= r.limit * 1000) {
      const p = current(r);
      if (p) p.alive = false;
      r.totalMs = r.limit * 1000;
      r.turnStartedAt = null;
      r.currentPlayerId = null;
      r.status = "eliminated";
      broadcast(r);
    }
  }, Math.max(0, remaining));
}

io.on("connection", socket => {
  socket.on("createRoom", ({name, limit}, cb) => {
    let roomCode;
    do { roomCode = code(); } while (rooms.has(roomCode));
    const room = {
      code: roomCode, limit: Math.max(1, Math.min(300, Number(limit) || 8)),
      status: "lobby", players: [], hostSocket: socket.id,
      currentPlayerId: null, totalMs: 0, turnStartedAt: null,
      playedThisRound: new Set(), winnerId: null
    };
    rooms.set(roomCode, room);
    socket.join(roomCode);
    socket.data.roomCode = roomCode;
    socket.data.role = "host";
    cb({ok:true, code:roomCode});
    socket.emit("hostState", hostState(room));
    broadcast(room);
  });

  socket.on("joinRoom", ({code: roomCode, name}, cb) => {
    const room = rooms.get(String(roomCode || "").toUpperCase());
    if (!room) return cb({ok:false, error:"Code de partie introuvable."});
    if (room.status !== "lobby") return cb({ok:false, error:"La partie a déjà commencé."});
    const cleanName = String(name || "Joueur").trim().slice(0, 20) || "Joueur";
    if (room.players.some(p => p.name.toLowerCase() === cleanName.toLowerCase()))
      return cb({ok:false, error:"Ce prénom est déjà utilisé."});
    const player = {id:socket.id, name:cleanName, alive:true, connected:true};
    room.players.push(player);
    socket.join(room.code);
    socket.data.roomCode = room.code;
    socket.data.role = "player";
    cb({ok:true});
    broadcast(room);
  });

  socket.on("startGame", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== "host" || room.status !== "lobby" || !room.players.length) return;
    room.playedThisRound.clear();
    room.totalMs = 0;
    room.winnerId = null;
    startTurn(room);
  });

  socket.on("buzz", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== "player" || room.status !== "playing") return;
    if (room.currentPlayerId !== socket.id) return;
    const elapsed = room.totalMs + (Date.now() - room.turnStartedAt);
    room.playedThisRound.add(socket.id);
    room.turnStartedAt = null;
    if (elapsed >= room.limit * 1000) {
      const p = current(room);
      if (p) p.alive = false;
      room.totalMs = room.limit * 1000;
      room.currentPlayerId = null;
      room.status = "eliminated";
      broadcast(room);
      return;
    }
    room.totalMs = elapsed;
    room.currentPlayerId = null;
    room.status = "between";
    broadcast(room);
    setTimeout(() => {
      const r = rooms.get(room.code);
      if (r && r.status === "between") startTurn(r);
    }, 900);
  });

  socket.on("nextRound", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== "host" || !["eliminated","finished"].includes(room.status)) return;
    if (room.players.filter(p => p.alive).length <= 1) {
      room.status = "finished";
      room.winnerId = room.players.find(p => p.alive)?.id || null;
      broadcast(room);
      return;
    }
    room.playedThisRound.clear();
    room.status = "between";
    startTurn(room);
  });

  socket.on("resetGame", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.role !== "host") return;
    room.players.forEach(p => p.alive = true);
    room.playedThisRound.clear();
    room.totalMs = 0;
    room.currentPlayerId = null;
    room.turnStartedAt = null;
    room.winnerId = null;
    room.status = "lobby";
    broadcast(room);
  });

  socket.on("disconnect", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return;
    if (socket.data.role === "host") {
      room.hostSocket = null;
    } else {
      const p = room.players.find(p => p.id === socket.id);
      if (p) p.connected = false;
      if (room.status === "playing" && room.currentPlayerId === socket.id) {
        room.turnStartedAt = null;
        p.alive = false;
        room.currentPlayerId = null;
        room.status = "eliminated";
      }
    }
    broadcast(room);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Buzzer Survie lancé sur le port ${PORT}`));
