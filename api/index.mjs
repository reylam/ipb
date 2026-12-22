import dns from 'node:dns';
import { createApp } from '../apps/api/dist/app.js';
import { createStoreRepository } from '../apps/api/dist/repositories/index.js';

dns.setDefaultResultOrder('ipv4first');

const repo = createStoreRepository();
const app = createApp({ repo });

export default app;
