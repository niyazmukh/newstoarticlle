const normalizePayload = (payload) => {
  if (!payload) {
    return {};
  }
  if (typeof payload === 'object') {
    return payload;
  }
  return { value: payload };
};

const createStageEmitter = (stageName, emit) => {
  const send = (status, payload) => {
    if (typeof emit !== 'function') {
      return;
    }
    emit({
      stage: stageName,
      status,
      ...normalizePayload(payload),
      timestamp: new Date().toISOString(),
    });
  };

  return {
    start(payload) {
      send('start', payload);
    },
    progress(payload) {
      send('progress', payload);
    },
    success(payload) {
      send('success', payload);
    },
    failure(error) {
      const message = error && error.message ? error.message : String(error);
      send('failure', { error: message });
    },
  };
};

module.exports = { createStageEmitter };
