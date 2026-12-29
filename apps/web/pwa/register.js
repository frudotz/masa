/* global document, navigator, window, URL, setTimeout */
// Register independently of the app so an app startup failure cannot stop updates.
if ('serviceWorker' in navigator) {
  const script = new URL('sw.js', document.currentScript.src);
  const start = (mayRetry) => {
    // The very first install can be cut short, for example when its page is closed at once. Nothing
    // else would start it again before the next visit.
    const again = () => {
      if (mayRetry) setTimeout(() => start(false), 3000);
    };
    void navigator.serviceWorker
      .register(script, { updateViaCache: 'none' })
      .then((registration) => {
        // A browser that refuses workers may answer with nothing.
        if (!registration || navigator.connection?.saveData) return;
        const warm = () => {
          // An ancestor scope may control this page while its own worker installs.
          const worker =
            registration.active ??
            registration.installing ??
            registration.waiting;
          if (!worker) return again();
          // The browser keeps the message until the worker is active. Do not wait for 'activated':
          // WebKit never says it to a page that was opened during the activation.
          const warmWhenActive = () => {
            const active = ['activating', 'activated'].includes(worker.state);
            if (active) worker.postMessage('warm');
            if (active || worker.state === 'redundant') {
              worker.removeEventListener('statechange', warmWhenActive);
              if (!active && !registration.active) again();
            }
          };
          worker.addEventListener('statechange', warmWhenActive);
          warmWhenActive();
        };
        if (document.readyState === 'complete') warm();
        else window.addEventListener('load', warm, { once: true });
      })
      .catch(() => {
        /* The application also works without offline support. */
      });
  };
  start(true);
}
