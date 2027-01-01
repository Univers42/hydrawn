/**
 * A moment's rest that lets the page paint and be pressed, without a timer's four milliseconds.
 * Nor its second in a hidden tab, for one begun just before the tab was hidden.
 */
export function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}
