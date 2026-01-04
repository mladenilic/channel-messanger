import test from 'node:test';
import assert from 'node:assert/strict';

import { createFakeMessageChannel, createFakeWindow } from './fakes.mjs';

import ChannelMessenger from '../src/channel-messenger.js';

test.beforeEach(() => {
  global.MessageChannel = createFakeMessageChannel;
});

test.afterEach(() => {
  delete global.MessageChannel;
});

test('connect() resolves when receiver is waiting for connection', async () => {
  const receiverWindow = createFakeWindow();
  const iframe = { contentWindow: receiverWindow };

  const receiver = new ChannelMessenger();
  const sender = new ChannelMessenger();

  const waitP = receiver.waitForConnection(receiverWindow);
  const connectP = sender.connect(iframe);

  await Promise.all([waitP, connectP]);

  assert.equal(sender.connected, true);
  assert.equal(receiver.connected, true);
});

test('connect() retries until receiver starts listening', async () => {
  const receiverWindow = createFakeWindow();
  const iframe = { contentWindow: receiverWindow };

  const receiver = new ChannelMessenger();
  const sender = new ChannelMessenger({
    timeout: 20,
    connection: { retries: 5, delay: 10 },
  });

  const connectP = sender.connect(iframe);

  setTimeout(() => {
    receiver.waitForConnection(receiverWindow);
  }, 25);

  await connectP;
  assert.equal(sender.connected, true);
});

test('send() rejects when not connected', async () => {
  const messenger = new ChannelMessenger();
  await assert.rejects(
    () => messenger.send('hi'),
    (err) => err instanceof Error && err.message === 'Not connected'
  );
});

test('close() resets connected flag after a successful connect', async () => {
  const receiverWindow = createFakeWindow();
  const iframe = { contentWindow: receiverWindow };

  const receiver = new ChannelMessenger();
  const sender = new ChannelMessenger();

  receiver.waitForConnection(receiverWindow);
  await sender.connect(iframe);

  assert.equal(sender.connected, true);
  await sender.close();
  assert.equal(sender.connected, false);
});

test('send() delivers a message to the receiver and resolves after ACK', async () => {
  const receiverWindow = createFakeWindow();
  const iframe = { contentWindow: receiverWindow };

  const receiver = new ChannelMessenger();
  const sender = new ChannelMessenger();

  const received = new Promise((resolve) => {
    receiver.onMessage((msg) => {
      if (msg.opcode === ChannelMessenger.opcodes.MESSAGE && msg.payload === 'hello') {
        resolve(msg);
      }
    });
  });

  receiver.waitForConnection(receiverWindow);
  await sender.connect(iframe);

  const sendPromise = sender.send('hello');

  const [receivedMsg] = await Promise.all([received, sendPromise]);
  assert.equal(receivedMsg.payload, 'hello');
});


