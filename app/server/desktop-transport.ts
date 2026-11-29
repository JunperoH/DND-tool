import type { Application } from 'express';
import { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { Duplex } from 'node:stream';

export type DesktopCall = {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
  revision?: number;
  buildRevision?: number;
};

/** Give the same Express routes an in-process request/response pair. */
export function dispatchDesktopCall(app: Application, call: DesktopCall) {
  return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const transport = new Duplex({
      read() {},
      write(chunk: Buffer, _encoding, done) {
        chunks.push(chunk);
        done();
      },
    });
    const socket = transport as Socket;
    const req = new IncomingMessage(socket);
    req.method = call.method;
    req.url = call.path;
    req.httpVersion = '1.1';
    req.httpVersionMajor = 1;
    req.httpVersionMinor = 1;
    req.headers = {};
    if (call.revision !== undefined) req.headers['if-match'] = String(call.revision);
    if (call.buildRevision !== undefined) req.headers['if-unmodified-build'] = String(call.buildRevision);
    if (call.body !== undefined) {
      const body = Buffer.from(JSON.stringify(call.body));
      req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = String(body.length);
      req.push(body);
    }
    req.complete = true;
    req.push(null);

    const res = new ServerResponse(req);
    res.assignSocket(socket);
    res.useChunkedEncodingByDefault = false;
    res.once('error', reject);
    socket.once('error', reject);
    res.once('finish', () => {
      try {
        const bytes = Buffer.concat(chunks);
        const headerEnd = bytes.indexOf('\r\n\r\n');
        const body = headerEnd < 0 ? '' : bytes.subarray(headerEnd + 4).toString('utf8');
        const json = String(res.getHeader('content-type')).includes('application/json');
        resolve({ status: res.statusCode, body: body && json ? JSON.parse(body) : body || null });
      } catch (error) {
        reject(error);
      } finally {
        socket.destroy();
      }
    });
    app(req, res);
  });
}
