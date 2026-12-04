const dotenv = require('dotenv');

dotenv.config();

function readPort(value) {
  const port = Number.parseInt(value, 10);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  return port;
}

const env = Object.freeze({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: readPort(process.env.PORT || '3000'),
  mongoUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/meetmind',
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
});

module.exports = { env };
