function getHealthStatus() {
  return {
    status: 'ok',
    service: 'meetmind-backend',
  };
}

module.exports = { getHealthStatus };
