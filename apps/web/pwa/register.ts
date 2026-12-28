export function registerPwa(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .then(() => {
      void navigator.serviceWorker.ready.then((registration) => {
        const remember = (entries: PerformanceEntry[]): void => {
          const urls = entries
            .map((entry) => entry.name)
            .filter((name) => {
              const url = new URL(name);
              return (
                url.origin === location.origin &&
                !url.search &&
                url.pathname.startsWith(`${import.meta.env.BASE_URL}assets/`)
              );
            });
          if (urls.length) registration.active?.postMessage({ assets: urls });
        };
        remember(performance.getEntriesByType('resource'));
        new PerformanceObserver((list) => remember(list.getEntries())).observe({
          type: 'resource',
        });
      });
      const connection = (
        navigator as Navigator & { connection?: { saveData?: boolean } }
      ).connection;
      if (connection?.saveData) return;
      const warm = (): void => {
        void navigator.serviceWorker.ready.then((registration) =>
          registration.active?.postMessage('warm'),
        );
      };
      if ('requestIdleCallback' in window) window.requestIdleCallback(warm);
      else setTimeout(warm, 3000);
    })
    .catch(() => {
      /* The application also works without offline support. */
    });
}
