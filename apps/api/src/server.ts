import 'dotenv/config';
import { resolveGeminiModel } from './agent/orchestrator.js';
import { createApp } from './app.js';
import { createStoreRepository } from './repositories/index.js';

const port = Number(process.env.PORT ?? 4000);
const repo = createStoreRepository();
const app = createApp({ repo });
const activeModel = resolveGeminiModel(process.env.GEMINI_MODEL);

app.listen(port, () => {
  console.log(
    `[API] Server listening on http://localhost:${port} (repo=${repo.kind}, model=${activeModel})`
  );
});
