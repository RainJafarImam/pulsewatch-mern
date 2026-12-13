import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { connectDB, disconnectDB } from './config/db.js';
import { getHealth } from './controllers/serviceController.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import serviceRoutes from './routes/serviceRoutes.js';

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

// Security headers, CORS, and bounded JSON parsing
app.use(helmet());
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json({ limit: '64kb' }));

// API routes
app.get('/api/health', getHealth);
app.use('/api/services', serviceRoutes);

// 404 and centralized error handling
app.use(notFound);
app.use(errorHandler);

let httpServer = null;

async function shutdown(signal) {
  console.log(`\nReceived ${signal}. Closing PulseWatch AI server gracefully...`);
  try {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    await disconnectDB();
    console.log('Graceful shutdown complete.');
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function startServer() {
  try {
    await connectDB();
    httpServer = app.listen(PORT, () => {
      console.log(`PulseWatch AI server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start PulseWatch AI server:', err.message);
    process.exit(1);
  }
}

startServer();
