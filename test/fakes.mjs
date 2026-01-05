export function createFakeMessageChannel() {
  const port1 = createFakePort();
  const port2 = createFakePort();
  port1._peer = port2;
  port2._peer = port1;
  return { port1, port2 };
}

function createFakePort() {
  return {
    onmessage: null,
    onmessageerror: null,
    _peer: null,
    _closed: false,
    postMessage(data) {
      if (this._closed) return;
      const peer = this._peer;
      if (!peer || peer._closed) return;

      const deliver = () => {
        if (peer._closed) return;
        if (typeof peer.onmessage === 'function') peer.onmessage({ data });
      };

      // MessagePort delivery is async in browsers; model that to avoid race conditions in tests.
      if (typeof queueMicrotask === 'function') queueMicrotask(deliver);
      else setTimeout(deliver, 0);
    },
    close() {
      this._closed = true;
    }
  };
}

function createFakeEventTarget() {
  const listeners = new Map();

  return {
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      const set = listeners.get(type);
      if (!set) return;
      set.delete(handler);
    },
    dispatchEvent(type, event) {
      const set = listeners.get(type);
      if (!set) return;
      [...set].forEach(fn => fn(event));
    }
  };
}

export function createFakeWindow() {
  const target = createFakeEventTarget();
  return {
    addEventListener: target.addEventListener,
    removeEventListener: target.removeEventListener,
    // Mimic Window.postMessage(message, origin, transferList)
    postMessage(message, _origin = '*', transferList = []) {
      const ports = transferList.filter(x => x && typeof x.postMessage === 'function');
      const deliver = () => target.dispatchEvent('message', { data: message, ports });
      // Window.postMessage is async in browsers; model that for realism.
      if (typeof queueMicrotask === 'function') queueMicrotask(deliver);
      else setTimeout(deliver, 0);
    }
  };
}