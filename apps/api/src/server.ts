import 'dotenv/config';
import { createApp } from './app.js';
import { createStoreRepository } from './repositories/index.js';

const port = Number(process.env.PORT ?? 4000);
const repo = createStoreRepository();
const app = createApp({ repo });

app.listen(port, () => {
  console.log(
    `[API] Server listening on http://localhost:${port} (repo=${repo.kind}, model=${process.env.GEMINI_MODEL ?? 'gemini-4-hydrogen'})`
  );
});
