import { createConnection } from 'node:net';

// Only probe the configured listeners. Never sign in or read a student's data.
function listening(address) {
  const target = new URL('tcp://' + address);
  return new Promise((resolve) => {
    const socket = createConnection({
      host: target.hostname.replace(/^\[|\]$/g, ''),
      port: Number(target.port),
    });
    const finish = (ok) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 1000);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

// Share one check across concurrent requests and bound the public probe rate.
export function readiness(addresses, probe = listening, now = Date.now) {
  let result;
  let expires = 0;
  return () => {
    if (!result || now() >= expires) {
      expires = now() + 2000;
      result = Promise.all(addresses.map(async address => probe(address)))
        .then(values => values.every(Boolean))
        .catch(() => false);
    }
    return result;
  };
}
