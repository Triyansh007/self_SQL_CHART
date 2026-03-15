// src/server.js

import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import { intelligenceRoute } from './api/intelligenceRoute.js';

dotenv.config();

const app = express();
const PORT = process.env.INTELLIGENCE_PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '500mb' }));

app.post('/api/intelligence', intelligenceRoute);

app.listen(PORT, () => {
    console.log(`🧠 Intelligence API running on :${PORT}`);
});