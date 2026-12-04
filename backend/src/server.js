const app = require('./app');
const { connectDatabase } = require('./config/database');
const { env } = require('./config/env');

async function startServer() {
  await connectDatabase();

  app.listen(env.port, () => {
    console.log(`Backend listening on port ${env.port}`);
  });
}

startServer().catch((error) => {
  console.error('Unable to start backend', error);
  process.exit(1);
});
