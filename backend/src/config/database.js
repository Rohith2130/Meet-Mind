const mongoose = require('mongoose');

const { env } = require('./env');

async function connectDatabase() {
  if (!env.mongoUri) {
    throw new Error('MONGODB_URI must be configured before starting the backend.');
  }

  await mongoose.connect(env.mongoUri);
  console.log('Connected to MongoDB');
}

module.exports = { connectDatabase };
