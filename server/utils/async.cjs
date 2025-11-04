const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal && signal.aborted) {
    return reject(new Error('Aborted'));
  }

  const onAbort = () => {
    clearTimeout(timer);
    reject(new Error('Aborted'));
  };

  const timer = setTimeout(() => {
    if (signal && typeof signal.removeEventListener === 'function') {
      signal.removeEventListener('abort', onAbort);
    }
    resolve();
  }, ms);

  if (signal && typeof signal.addEventListener === 'function') {
    signal.addEventListener('abort', onAbort);
  }
});

module.exports = {
  sleep,
};
