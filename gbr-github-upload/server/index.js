const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const db = require('./db');
const { seedDatabase } = require('./db/seed');
const publicRoutes = require('./routes/public');
const adminRoutes = require('./routes/admin');

function createApp() {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'GBR — On and Off Campus Makeup Lessons' });
  });

  app.use('/api/public', publicRoutes);
  app.use('/api/admin', adminRoutes);

  // Error handler for Multer / JSON errors
  app.use((err, _req, res, next) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Bad request.' });
    }
    next();
  });

  // Serve built React frontend in production or when client/dist exists
  const distDir = path.join(config.ROOT_DIR, 'client', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

async function startServer() {
  await db.initDb();
  await seedDatabase();
  const app = createApp();
  return new Promise((resolve) => {
    const server = app.listen(config.PORT, () => {
      console.log(`GBR server listening on http://localhost:${config.PORT}`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start GBR server:', err);
    process.exit(1);
  });
}

module.exports = { createApp, startServer };
