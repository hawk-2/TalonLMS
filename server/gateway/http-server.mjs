import { createServer as createHttp1Server } from 'node:http';
import { createServer as createHttp2Server } from 'node:http2';
import { createServer as createTcpServer } from 'node:net';

export function createGatewayServer(handler, http2 = false) {
  const http1 = createHttp1Server(handler);
  if (!http2) return http1;

  // Fly's public proxy uses h2c. Its machine health check can still arrive over HTTP/1.
  const h2 = createHttp2Server(handler);
  return createTcpServer((socket) => {
    const onTimeout = () => socket.destroy();
    socket.setTimeout(5000, onTimeout);
    const dispatch = () => {
      const prefix = socket.read(3);
      if (!prefix) return;
      socket.off('readable', dispatch);
      socket.off('timeout', onTimeout);
      socket.setTimeout(0);
      socket.unshift(prefix);
      const server = prefix.toString() === 'PRI' ? h2 : http1;
      server.emit('connection', socket);
      socket.resume();
    };
    socket.on('readable', dispatch);
  });
}
