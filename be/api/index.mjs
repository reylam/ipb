import dns from 'node:dns';
import { createApp } from '../dist/app.js';
import { createStoreRepository } from '../dist/repositories/index.js';

dns.setDefaultResultOrder('ipv4first');

const repo = createStoreRepository();
const app = createApp({ repo });

export default app;
