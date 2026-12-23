import 'dotenv/config';
import { resolveGeminiModel } from './agent/orchestrator.js';
import { createApp } from './app.js';
import { createStoreRepository, disconnectPrisma } from './repositories/index.js';

const port = Number(process.env.PORT ?? 4000);
const repo = createStoreRepository();
const app = createApp({ repo });
const activeModel = resolveGeminiModel(process.env.GEMINI_MODEL);

const server = app.listen(port, () => {
  console.log(
    `[API] Server listening on http://localhost:${port} (repo=${repo.kind}, model=${activeModel})`
  );
});

const shutdown = async (signal: string) => {
  console.log(`[API] Received ${signal}, shutting down cleanly...`);
  server.close(async () => {
    await disconnectPrisma().catch((err) => {
      console.error('[API] Prisma disconnect error:', err);
    });
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
};

process.once('SIGINT', () => {
  void shutdown('SIGINT');
});
process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});
