import uniqueId from './util/unique-id.js';

const ChannelMessenger = class {
  static opcodes = {
    CONNECT: 'messenger::connect',
    CLOSE: 'messenger::close',
    ACK: 'messenger::ack',
    MESSAGE: 'messenger::message',
  };

  #errorHandler = null;

  constructor(options = {}) {
    this.options = {
      timeout: 2000,
      connection: {
        retries: 10,
        delay: 500,
      },
      ...options
    }

    this.listeners = {
      global: [],
      ack: {},
    };

    this.connected = false;
  }

  connect(target, origin='*') {
    const { retries, delay } = this.options.connection;

    if (!target?.contentWindow?.postMessage) {
      return Promise.reject(new Error('Invalid target'));
    }
    const attempt = (n) => {
      const channel = new MessageChannel();
      const message = this.#buildMessage(null, ChannelMessenger.opcodes.CONNECT);

      this.#attachPort(channel.port1);
  
      try {
        target.contentWindow.postMessage(message, origin, [channel.port2]);
      } catch (err) {
        this.#detachPort();

        return Promise.reject(err);
      }
  
      return this.#ackPromise(message).then(() => {
        this.connected = true;
      }).catch((err) => {
        if (this.port === channel.port1) {
          this.#detachPort();
        }

        if (n >= retries) throw err;

        return new Promise(res => setTimeout(res, delay)).then(() => attempt(n + 1));
      });
    };
  
    return attempt(0);
  }

  close() {
    if (!this.connected) {
      return Promise.reject(new Error('Not connected'));
    }

    return this.send(null, ChannelMessenger.opcodes.CLOSE).then(message => {
      this.#handleClose();

      return message;
    })
  }

  send(payload, opcode) {
    return this.#send(this.#buildMessage(payload, opcode));
  }

  waitForConnection(target) {
    if (this.connected) return Promise.reject(new Error('Already connected'));

    return new Promise((resolve) => {
      const handler = (event) => {
        if (!this.connected) {
          this.#handleMessage(event);
        }

        if (this.connected) {
          cleanup();
          resolve();
        }
      };

      const cleanup = () => target.removeEventListener('message', handler);
      target.addEventListener('message', handler);
    });
  }

  onMessage(listener) {
    this.listeners.global.push(listener);
  }

  onError(handler) {
    this.#errorHandler = handler;
  }

  #send(message) {
    if (!this.connected) {
      return Promise.reject(new Error('Not connected'));
    }

    this.port.postMessage(message);
    return this.#ackPromise(message);
  }

  #ack(id) {
    this.send(id, ChannelMessenger.opcodes.ACK);
  }

  #ackPromise(message) {
    return new Promise((resolve, reject) => {
      if (message.opcode === ChannelMessenger.opcodes.ACK) {
        return resolve(message);
      }

      let timeout = setTimeout(() => {
        delete this.listeners.ack[message.id];
        reject(new Error('ACK not received'));
      }, this.options.timeout);

      this.listeners.ack[message.id] = () => {
        clearTimeout(timeout);
        delete this.listeners.ack[message.id];

        resolve(message);
      };
    });
  }

  #attachPort(port) {
    this.port = port;
    this.port.onmessage = this.#handleMessage.bind(this);
    this.port.onmessageerror = this.#handleError.bind(this);
  }
  
  #detachPort() {
    this.port?.close();
    this.port = null;
  }

  #handleClose() {
    this.#detachPort();
    this.connected = false;
    this.listeners.ack = {};
  }

  #handleMessage(originalMessage) {
    const message = originalMessage.data;

    switch (message.opcode) {
      case ChannelMessenger.opcodes.CONNECT:
        if (this.connected) {
          this.#handleClose();
        }

        this.#attachPort(originalMessage.ports[0]);
        this.connected = true;
        this.#ack(message.id);
        break;
      case ChannelMessenger.opcodes.CLOSE:
        this.#ack(message.id);
        this.#handleClose();
        break;
      case ChannelMessenger.opcodes.ACK:
        this.#handleAck(message.payload);
        break;
      default:
        this.#ack(message.id);
        this.#processMessage(message);
    }
  };

  #handleError(originalMessage) {
    if (!this.#errorHandler) {
      return;
    }

    const message = originalMessage.data;
    this.#errorHandler(message);
  }

  #handleAck(id) {
    if (!this.listeners.ack[id]) {
      return;
    }

    this.listeners.ack[id](id);
  }

  #processMessage(message) {
    this.listeners.global.forEach(l => l(message));
  }

  #buildMessage(payload, opcode = ChannelMessenger.opcodes.MESSAGE) {
    return {
      id: uniqueId(),
      opcode,
      payload
    }
  }
}

export default ChannelMessenger;