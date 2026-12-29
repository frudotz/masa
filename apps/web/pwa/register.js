/* global document, navigator, window, URL */
// Register independently of the app so an app startup failure cannot stop updates.
if ('serviceWorker' in navigator) {
  const script = new URL('sw.js', document.currentScript.src);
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
        if (!worker) return;
        const warmWhenActive = () => {
          if (worker.state === 'activated') worker.postMessage('warm');
          if (worker.state === 'activated' || worker.state === 'redundant') {
            worker.removeEventListener('statechange', warmWhenActive);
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
}
