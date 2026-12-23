import { createApp } from './app.js';
import { demoMode, host, port } from './config/index.js';
import { closeDatabase } from './database/index.js';

const app = await createApp();
const server = app.listen(port, host, error => {
  if (error) throw error;
  console.log(`Arci API listening on http://${host}:${port}/api`);
  if (demoMode)
    console.warn('Demo mode uses a public OTP. Use only for local testing.');
});

function shutdown() {
  server.close(() => closeDatabase());
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
