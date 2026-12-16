const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const TOPIC_PREFIX = 'sevenskop-v1/r/';
const KEEPALIVE_SEC = 25;
const PING_INTERVAL_MS = 18000;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function encodeRemainingLength(length) {
  const bytes = [];
  let n = length;
  do {
    let digit = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) digit |= 128;
    bytes.push(digit);
  } while (n > 0);
  return new Uint8Array(bytes);
}

export function decodeRemainingLength(buf, offset) {
  let multiplier = 1;
  let value = 0;
  let idx = offset;
  let byte;
  do {
    if (idx >= buf.length) return null;
    byte = buf[idx++];
    value += (byte & 127) * multiplier;
    if (multiplier > 128 * 128 * 128) throw new Error('Malformed MQTT remaining length');
    multiplier *= 128;
  } while ((byte & 128) !== 0);
  return { value, nextOffset: idx };
}

function concatBytes(parts) {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function encodeUtf8String(str) {
  const utf8 = textEncoder.encode(String(str));
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function encodePacket(headerByte, body) {
  const rem = encodeRemainingLength(body.length);
  const out = new Uint8Array(1 + rem.length + body.length);
  out[0] = headerByte;
  out.set(rem, 1);
  out.set(body, 1 + rem.length);
  return out;
}

export function buildConnectPacket({ clientId, keepAliveSec = KEEPALIVE_SEC, will = null }) {
  let flags = 0x02; // Clean session
  const payloadParts = [encodeUtf8String(clientId)];
  if (will && will.topic) {
    flags |= 0x04; // Will flag
    if (will.retain) flags |= 0x20;
    payloadParts.push(encodeUtf8String(will.topic));
    payloadParts.push(encodeUtf8String(will.payload || ''));
  }
  const varHeader = concatBytes([
    encodeUtf8String('MQTT'),
    new Uint8Array([4, flags, (keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]),
  ]);
  return encodePacket(0x10, concatBytes([varHeader, ...payloadParts]));
}

export function buildSubscribePacket(packetId, topics) {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const parts = [idBytes];
  for (const topic of topics) {
    parts.push(encodeUtf8String(topic));
    parts.push(new Uint8Array([0])); // QoS 0
  }
  return encodePacket(0x82, concatBytes(parts));
}

export function buildPublishPacket(topic, payload) {
  const topicBytes = encodeUtf8String(topic);
  const msgBytes = typeof payload === 'string' ? textEncoder.encode(payload) : payload;
  return encodePacket(0x30, concatBytes([topicBytes, msgBytes]));
}

export function buildPingReqPacket() {
  return new Uint8Array([0xc0, 0x00]);
}

export function buildDisconnectPacket() {
  return new Uint8Array([0xe0, 0x00]);
}

export function decodeMqttPackets(buffer) {
  const packets = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (offset + 2 > buffer.length) break;
    const header = buffer[offset];
    const type = header >> 4;
    const rem = decodeRemainingLength(buffer, offset + 1);
    if (!rem) break;
    const packetEnd = rem.nextOffset + rem.value;
    if (packetEnd > buffer.length) break;

    const body = buffer.subarray(rem.nextOffset, packetEnd);
    if (type === 3) {
      // PUBLISH
      if (body.length >= 2) {
        const topicLen = (body[0] << 8) | body[1];
        let pos = 2 + topicLen;
        const topic = textDecoder.decode(body.subarray(2, pos));
        const qos = (header >> 1) & 0x03;
        let packetId = null;
        if (qos > 0 && pos + 2 <= body.length) {
          packetId = (body[pos] << 8) | body[pos + 1];
          pos += 2;
        }
        const payload = textDecoder.decode(body.subarray(pos));
        packets.push({ type, topic, payload, packetId });
      }
    } else if (type === 2) {
      // CONNACK
      packets.push({ type, returnCode: body.length >= 2 ? body[1] : 0 });
    } else if (type === 9) {
      // SUBACK
      packets.push({ type });
    } else if (type === 13) {
      // PINGRESP
      packets.push({ type });
    } else {
      packets.push({ type });
    }
    offset = packetEnd;
  }
  return {
    packets,
    remaining: offset === 0 ? buffer : buffer.subarray(offset),
  };
}

function makeEmitter() {
  const listeners = new Map();
  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(fn);
    },
    emit(event, ...args) {
      const list = listeners.get(event);
      if (!list) return;
      for (const fn of list.slice()) {
        try {
          fn(...args);
        } catch (err) {
          void err;
        }
      }
    },
  };
}

function randomClientSuffix() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2, 12);
}

class MqttWsClient {
  constructor({ url, clientId, topics, will = null, onReady, onMessage, onClose }) {
    this.url = url;
    this.clientId = clientId;
    this.topics = topics;
    this.will = will;
    this.onReady = onReady;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.ws = null;
    this.ready = false;
    this.closed = false;
    this.rxBuffer = new Uint8Array(0);
    this.packetId = 1;
    this.pingTimer = null;
  }

  connect() {
    if (this.closed || typeof WebSocket === 'undefined') return;
    let ws;
    try {
      ws = new WebSocket(this.url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch (err) {
      if (this.onClose) this.onClose(err);
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.closed || this.ws !== ws) return;
      this.sendRaw(buildConnectPacket({ clientId: this.clientId, will: this.will }));
    };
    ws.onmessage = (event) => {
      if (this.closed || this.ws !== ws) return;
      const chunk = new Uint8Array(event.data);
      this.rxBuffer = concatBytes([this.rxBuffer, chunk]);
      let decoded;
      try {
        decoded = decodeMqttPackets(this.rxBuffer);
      } catch (err) {
        this.destroy();
        if (this.onClose) this.onClose(err);
        return;
      }
      this.rxBuffer = decoded.remaining;
      for (const pkt of decoded.packets) {
        if (pkt.type === 2) {
          if (pkt.returnCode !== 0) {
            this.destroy();
            if (this.onClose) this.onClose(new Error('MQTT CONNACK ' + pkt.returnCode));
            return;
          }
          if (this.topics.length > 0) {
            this.sendRaw(buildSubscribePacket(this.packetId++, this.topics));
          } else {
            this.markReady();
          }
        } else if (pkt.type === 9) {
          this.markReady();
        } else if (pkt.type === 3) {
          if (this.onMessage) this.onMessage(pkt.topic, pkt.payload);
        }
      }
    };
    ws.onerror = () => {
      if (this.closed || this.ws !== ws) return;
      this.destroy();
      if (this.onClose) this.onClose(new Error('WebSocket error'));
    };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      this.destroy();
      if (this.onClose) this.onClose();
    };
  }

  markReady() {
    if (this.ready || this.closed) return;
    this.ready = true;
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (this.ready && !this.closed) this.sendRaw(buildPingReqPacket());
    }, PING_INTERVAL_MS);
    if (this.onReady) this.onReady();
  }

  sendRaw(bytes) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    try {
      this.ws.send(bytes);
      return true;
    } catch {
      return false;
    }
  }

  publish(topic, payload) {
    if (!this.ready || this.closed) return false;
    const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return this.sendRaw(buildPublishPacket(topic, raw));
  }

  destroy(sendDisconnect = false) {
    if (this.closed) return;
    this.closed = true;
    this.ready = false;
    clearInterval(this.pingTimer);
    this.pingTimer = null;
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      if (sendDisconnect && ws.readyState === 1) {
        try {
          ws.send(buildDisconnectPacket());
        } catch (e) {
          void e;
        }
      }
      try {
        ws.close();
      } catch (e) {
        void e;
      }
    }
  }
}

export function createHostRelay(code, { onConnection, onReady, onError, brokers = DEFAULT_BROKERS } = {}) {
  const baseTopic = TOPIC_PREFIX + code;
  const inTopic = `${baseTopic}/in`;
  const hostByeTopic = `${baseTopic}/host-bye`;
  const guestConns = new Map();
  const clients = new Array(brokers.length).fill(null);
  const reconnectTimers = new Array(brokers.length).fill(null);
  let closed = false;
  let readyFired = false;
  let failedCount = 0;

  function makeGuestConn(gid, clientIdx) {
    const emitter = makeEmitter();
    const outTopic = `${baseTopic}/g/${gid}`;
    const conn = {
      open: true,
      isRelay: true,
      _clientIdx: clientIdx,
      on: emitter.on,
      _emit: emitter.emit,
      send(payload) {
        const client = clients[conn._clientIdx];
        if (!conn.open || !client || !client.ready) return;
        client.publish(outTopic, { t: 'msg', payload });
      },
      close() {
        if (!conn.open) return;
        conn.open = false;
        guestConns.delete(gid);
        const client = clients[conn._clientIdx];
        if (client && client.ready) {
          client.publish(outTopic, { t: 'close' });
        }
        emitter.emit('close');
      },
    };
    return conn;
  }

  function handleIncoming(clientIdx, topic, rawPayload) {
    if (closed || topic !== inTopic) return;
    let msg;
    try {
      msg = JSON.parse(rawPayload);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || !msg.gid) return;
    const gid = String(msg.gid);
    const client = clients[clientIdx];
    if (msg.t === 'connect') {
      let conn = guestConns.get(gid);
      if (!conn) {
        conn = makeGuestConn(gid, clientIdx);
        guestConns.set(gid, conn);
        if (client && client.ready) {
          client.publish(`${baseTopic}/g/${gid}`, { t: 'ack' });
        }
        if (onConnection) onConnection(conn);
      } else if (conn.open) {
        conn._clientIdx = clientIdx;
        if (client && client.ready) {
          client.publish(`${baseTopic}/g/${gid}`, { t: 'ack' });
        }
      }
    } else if (msg.t === 'msg') {
      const conn = guestConns.get(gid);
      if (conn && conn.open) conn._emit('data', msg.payload);
    } else if (msg.t === 'bye') {
      const conn = guestConns.get(gid);
      if (conn && conn.open) {
        conn.open = false;
        guestConns.delete(gid);
        conn._emit('close');
      }
    }
  }

  function connectAt(index) {
    if (closed) return;
    clearTimeout(reconnectTimers[index]);
    if (clients[index]) {
      clients[index].destroy(false);
      clients[index] = null;
    }
    const url = brokers[index];
    if (!url) return;
    const client = new MqttWsClient({
      url,
      clientId: `ss-h-${code}-${index}-${randomClientSuffix()}`,
      topics: [inTopic],
      will: { topic: hostByeTopic, payload: '1', retain: false },
      onReady() {
        if (closed || clients[index] !== client) return;
        if (!readyFired) {
          readyFired = true;
          if (onReady) onReady();
        }
      },
      onMessage: (topic, payload) => handleIncoming(index, topic, payload),
      onClose() {
        if (closed || clients[index] !== client) return;
        clients[index] = null;
        if (!readyFired) {
          failedCount++;
          if (failedCount >= brokers.length && onError) {
            onError(new Error('Relay brokers unreachable'));
          }
        }
        reconnectTimers[index] = setTimeout(() => {
          if (!closed) connectAt(index);
        }, 2500);
      },
    });
    clients[index] = client;
    client.connect();
  }

  for (let i = 0; i < brokers.length; i++) connectAt(i);

  return {
    isReady() {
      return clients.some((c) => !!(c && c.ready));
    },
    ensureConnected() {
      if (closed) return;
      for (let i = 0; i < brokers.length; i++) {
        if (!clients[i] || clients[i].closed) connectAt(i);
      }
    },
    close() {
      if (closed) return;
      closed = true;
      for (let i = 0; i < reconnectTimers.length; i++) clearTimeout(reconnectTimers[i]);
      for (const conn of Array.from(guestConns.values())) {
        conn.open = false;
      }
      guestConns.clear();
      for (let i = 0; i < clients.length; i++) {
        const client = clients[i];
        clients[i] = null;
        if (client) {
          if (client.ready) client.publish(hostByeTopic, '1');
          client.destroy(true);
        }
      }
    },
  };
}

export function createRelayGuestConnection(code, { brokers = DEFAULT_BROKERS, timeoutMs = 10000 } = {}) {
  const baseTopic = TOPIC_PREFIX + code;
  const inTopic = `${baseTopic}/in`;
  const hostByeTopic = `${baseTopic}/host-bye`;
  const gid = 'g-' + randomClientSuffix();
  const outTopic = `${baseTopic}/g/${gid}`;
  const emitter = makeEmitter();

  let activeClient = null;
  let closed = false;
  let opened = false;
  let retryTimer = null;
  let fallbackTimer = null;
  let failTimer = null;

  const conn = {
    open: false,
    isRelay: true,
    on: emitter.on,
    send(payload) {
      if (!conn.open || closed || !activeClient || !activeClient.ready) return;
      activeClient.publish(inTopic, { t: 'msg', gid, payload });
    },
    close() {
      if (closed) return;
      closed = true;
      conn.open = false;
      clearTimeout(retryTimer);
      clearTimeout(fallbackTimer);
      clearTimeout(failTimer);
      if (activeClient) {
        if (activeClient.ready && opened) {
          activeClient.publish(inTopic, { t: 'bye', gid });
        }
        activeClient.destroy(true);
        activeClient = null;
      }
    },
  };

  function tryBroker(index) {
    if (closed || opened) return;
    if (activeClient) {
      activeClient.destroy(false);
      activeClient = null;
    }
    clearTimeout(retryTimer);
    const url = brokers[index];
    if (!url) return;

    const client = new MqttWsClient({
      url,
      clientId: `ss-${gid}-${index}`,
      topics: [outTopic, hostByeTopic],
      will: { topic: inTopic, payload: JSON.stringify({ t: 'bye', gid }), retain: false },
      onReady() {
        if (closed || activeClient !== client) return;
        client.publish(inTopic, { t: 'connect', gid });
        retryTimer = setTimeout(() => {
          if (!closed && !opened && activeClient === client && client.ready) {
            client.publish(inTopic, { t: 'connect', gid });
          }
        }, 1600);
      },
      onMessage(topic, rawPayload) {
        if (closed || activeClient !== client) return;
        if (topic === hostByeTopic) {
          if (opened) {
            conn.close();
            emitter.emit('close');
          }
          return;
        }
        if (topic !== outTopic) return;
        let msg;
        try {
          msg = JSON.parse(rawPayload);
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'ack' && !opened) {
          opened = true;
          conn.open = true;
          clearTimeout(retryTimer);
          clearTimeout(fallbackTimer);
          clearTimeout(failTimer);
          emitter.emit('open');
        } else if (msg.t === 'msg' && opened) {
          emitter.emit('data', msg.payload);
        } else if (msg.t === 'close') {
          conn.close();
          emitter.emit('close');
        }
      },
      onClose() {
        if (closed || activeClient !== client) return;
        activeClient = null;
        if (opened) {
          conn.open = false;
          closed = true;
          clearTimeout(retryTimer);
          clearTimeout(fallbackTimer);
          clearTimeout(failTimer);
          emitter.emit('close');
        } else if (index + 1 < brokers.length) {
          clearTimeout(fallbackTimer);
          tryBroker(index + 1);
        }
      },
    });
    activeClient = client;
    client.connect();

    if (index + 1 < brokers.length) {
      clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(() => {
        if (!closed && !opened && activeClient === client) {
          tryBroker(index + 1);
        }
      }, Math.min(4200, Math.floor(timeoutMs * 0.45)));
    }
  }

  failTimer = setTimeout(() => {
    if (!closed && !opened) {
      conn.close();
      emitter.emit('error', new Error('Relay timeout'));
    }
  }, timeoutMs);

  tryBroker(0);
  return conn;
}
