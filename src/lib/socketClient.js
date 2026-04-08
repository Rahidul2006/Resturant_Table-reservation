import { io } from 'socket.io-client';

const PORT = process.env.PORT || '3000';
let socket = global.wsclient;

export function emitUpdate(type, payload = {}) {
  try {
     if (!socket) {
        socket = io(`http://127.0.0.1:${PORT}`, { 
           transports: ['websocket'],
           reconnectionDelayMax: 10000,
        });
        global.wsclient = socket;
     }
     socket.emit('broadcast_update', { type, ...payload });
  } catch (e) {
     console.error('WS emit error:', e);
  }
}
