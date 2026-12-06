import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { createApp } from './app.ts';

const { values } = parseArgs({
  options: {
    production: { type: 'boolean', default: false },
    host: { type: 'string' },
    port: { type: 'string' },
    strictPort: { type: 'boolean' },
  },
});
const production = values.production;
if (production) process.env.NODE_ENV = 'production';
const host = values.host ?? process.env.HOST ?? (production ? '0.0.0.0' : 'localhost');
const port = Number(values.port ?? process.env.PORT ?? (production ? 3000 : 5173));
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid server port.');

const server = createServer();
const app = await createApp({ production, httpServer: server });
server.on('request', app.handler);
server.once('error', async error => {
  console.error(error);
  await app.close();
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`Scribblr ${production ? 'production' : 'development'} SSR: http://${host}:${port}`);
});

function shutdown() {
  server.close();
  void app.close();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
