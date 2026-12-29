import { randomBytes } from 'node:crypto';
import { connect } from 'node:net';
import { ORIGIN } from './lab';
import type { Lab } from './lab';

/** A masked client frame. */
function frame(opcode: number, data: Uint8Array): Buffer {
  const { length } = data;
  const head =
    length < 126
      ? Buffer.from([0x80 | opcode, 0x80 | length])
      : Buffer.from([0x80 | opcode, 0x80 | 126, length >> 8, length & 255]);
  // A mask of zeros leaves the bytes as they are.
  return Buffer.concat([head, Buffer.alloc(4), data]);
}

export type Raw = Awaited<ReturnType<typeof rawSocket>>;
/**
 * A client that is no browser: it goes on sending after the room closed its socket and never
 * answers the close. The lab needs ORIGIN in ALLOWED_ORIGINS for it.
 */
export async function rawSocket(lab: Lab, room: string, ticket: string) {
  const { hostname, port } = await lab.mf.ready;
  const socket = connect(Number(port), hostname);
  let ended = false;
  let received = '';
  socket.on('error', () => (ended = true));
  socket.on('close', () => (ended = true));
  const upgraded = new Promise<void>((resolve, reject) => {
    socket.on('close', () => reject(new Error('No upgrade')));
    socket.on('data', (chunk: Buffer) => {
      if (received.includes('\r\n\r\n')) return;
      received += chunk.toString('latin1');
      if (!received.includes('\r\n\r\n')) return;
      if (received.startsWith('HTTP/1.1 101')) resolve();
      else reject(new Error(received.slice(0, 12)));
    });
  });
  socket.write(
    [
      'GET /v1/socket HTTP/1.1',
      `Host: ${hostname}`,
      'Connection: Upgrade',
      'Upgrade: websocket',
      `Origin: ${ORIGIN}`,
      'CF-Connecting-IP: 192.0.2.77',
      'Sec-WebSocket-Version: 13',
      `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}`,
      `Sec-WebSocket-Protocol: masa.v1, ${room}.${ticket}`,
      '\r\n',
    ].join('\r\n'),
  );
  await upgraded;
  return {
    ended: () => ended,
    send: (text: string, times: number) =>
      new Promise<void>((resolve) => {
        const one = frame(1, new TextEncoder().encode(text));
        socket.write(Buffer.concat(Array(times).fill(one)), () => resolve());
      }),
    destroy: () => socket.destroy(),
  };
}
