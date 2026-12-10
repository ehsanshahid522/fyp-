const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const User = require('../models/User');
const Request = require('../models/Request');
const { JWT_SECRET } = require('../middleware/authMiddleware');

const activeCalls = new Map();
const roomForUser = (userId) => `user_${userId}`;
const roomForRequest = (requestId) => `request_${requestId}`;

async function getRequestParticipant(requestId, userId) {
  const request = await Request.findOne({ id: requestId })
    .select('id driverId mechanicId status');
  if (!request || ![request.driverId, request.mechanicId].includes(userId)) {
    return null;
  }
  return request;
}

function attachSocketServer(httpServer, allowedOrigins) {
  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin)),
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 256 * 1024,
  });

  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      return next(new Error('Authentication required.'));
    }

    try {
      const claims = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
      if (!claims || typeof claims.id !== 'string') {
        return next(new Error('Invalid authenticated user.'));
      }
      const user = await User.findOne({ id: claims.id }).select('id fullName role isActive');
      if (!user || user.isActive === false) {
        return next(new Error('User account is unavailable.'));
      }
      socket.data.user = {
        id: user.id,
        fullName: user.fullName,
        role: user.role,
      };
      return next();
    } catch (error) {
      return next(new Error('Authentication failed.'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.join(roomForUser(user.id));

    socket.on('request:join', async ({ requestId } = {}) => {
      try {
        if (typeof requestId !== 'string' || requestId.length > 128) {
          return socket.emit('call:error', { message: 'A valid request ID is required.' });
        }
        const request = await getRequestParticipant(requestId, user.id);
        if (!request) {
          return socket.emit('call:error', { message: 'You are not a participant in this request.' });
        }
        socket.join(roomForRequest(requestId));
      } catch (error) {
        console.error('Socket request-room join failed:', error.name || 'UnknownError');
        socket.emit('call:error', { message: 'Unable to join this request.' });
      }
    });

    socket.on('call:initiate', async ({ requestId, targetUserId } = {}) => {
      try {
        if (typeof requestId !== 'string' || typeof targetUserId !== 'string') {
          return socket.emit('call:error', { message: 'A request and call recipient are required.' });
        }
        const request = await getRequestParticipant(requestId, user.id);
        if (!request || !targetUserId || targetUserId === user.id) {
          return socket.emit('call:error', { message: 'Call is not permitted for this request.' });
        }
        const peerId = request.driverId === user.id ? request.mechanicId : request.driverId;
        if (!peerId || peerId !== targetUserId || ['CANCELLED', 'COMPLETED'].includes(request.status)) {
          return socket.emit('call:error', { message: 'The other request participant cannot be called.' });
        }
        if (activeCalls.has(requestId)) {
          return socket.emit('call:error', { message: 'A call for this request is already in progress.' });
        }
        const peer = await User.findOne({ id: peerId }).select('fullName');
        const peerRoom = io.sockets.adapter.rooms.get(roomForUser(peerId));
        if (!peer || !peerRoom?.size) {
          return socket.emit('call:error', { message: 'The other participant is not connected right now.' });
        }
        const call = { requestId, callerId: user.id, recipientId: peerId, status: 'ringing' };
        activeCalls.set(requestId, call);
        call.ringTimeout = setTimeout(() => {
          if (activeCalls.get(requestId) !== call || call.status !== 'ringing') return;
          activeCalls.delete(requestId);
          io.to(roomForUser(call.callerId)).emit('call:timeout', { requestId });
          io.to(roomForUser(call.recipientId)).emit('call:ended', { requestId });
        }, 45_000);
        socket.emit('call:ringing', {
          requestId,
          peerId,
          peerName: peer?.fullName || 'Roadside assistance participant',
        });
        io.to(roomForUser(peerId)).emit('call:incoming', {
          requestId,
          callerId: user.id,
          callerName: user.fullName,
          peerName: user.fullName,
        });
      } catch (error) {
        console.error('Socket call initiation failed:', error.name || 'UnknownError');
        socket.emit('call:error', { message: 'Unable to start the call.' });
      }
    });

    socket.on('call:accept', ({ requestId } = {}) => {
      const call = activeCalls.get(requestId);
      if (!call || call.recipientId !== user.id || call.status !== 'ringing') {
        return socket.emit('call:error', { message: 'This call is no longer available.' });
      }
      call.status = 'connected';
      clearTimeout(call.ringTimeout);
      io.to(roomForUser(call.callerId)).emit('call:accepted', { requestId, peerId: user.id });
      io.to(roomForUser(call.recipientId)).emit('call:accepted', { requestId, peerId: call.callerId });
    });

    socket.on('call:reject', ({ requestId } = {}) => {
      const call = activeCalls.get(requestId);
      if (!call || call.recipientId !== user.id || call.status !== 'ringing') return;
      clearTimeout(call.ringTimeout);
      activeCalls.delete(requestId);
      io.to(roomForUser(call.callerId)).emit('call:rejected', { requestId });
      io.to(roomForUser(call.recipientId)).emit('call:ended', { requestId });
    });

    socket.on('call:end', ({ requestId } = {}) => {
      const call = activeCalls.get(requestId);
      if (!call || ![call.callerId, call.recipientId].includes(user.id)) return;
      clearTimeout(call.ringTimeout);
      activeCalls.delete(requestId);
      io.to(roomForUser(call.callerId)).emit('call:ended', { requestId });
      io.to(roomForUser(call.recipientId)).emit('call:ended', { requestId });
    });

    socket.on('call:audio-chunk', ({ requestId, base64, extension } = {}) => {
      const call = activeCalls.get(requestId);
      if (
        !call
        || call.status !== 'connected'
        || ![call.callerId, call.recipientId].includes(user.id)
        || typeof base64 !== 'string'
        || base64.length === 0
        || base64.length > 160_000
        || !['m4a', 'webm', '3gp'].includes(extension)
      ) {
        return;
      }
      const peerId = call.callerId === user.id ? call.recipientId : call.callerId;
      io.to(roomForUser(peerId)).emit('call:audio-chunk', { requestId, base64, extension });
    });

    socket.on('disconnect', () => {
      for (const [requestId, call] of activeCalls.entries()) {
        if (![call.callerId, call.recipientId].includes(user.id)) continue;
        clearTimeout(call.ringTimeout);
        activeCalls.delete(requestId);
        io.to(roomForUser(call.callerId)).emit('call:ended', { requestId });
        io.to(roomForUser(call.recipientId)).emit('call:ended', { requestId });
      }
    });
  });

  return io;
}

module.exports = { attachSocketServer };
