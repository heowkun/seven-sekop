import test from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeRemainingLength,
  decodeRemainingLength,
  buildConnectPacket,
  buildSubscribePacket,
  buildPublishPacket,
  decodeMqttPackets,
} from '../js/net-relay.js';

test('MQTT remaining length encode/decode untuk payload kecil dan besar', () => {
  for (const len of [0, 1, 127, 128, 300, 16383, 16384, 65535]) {
    const encoded = encodeRemainingLength(len);
    const decoded = decodeRemainingLength(encoded, 0);
    assert.deepEqual(decoded, { value: len, nextOffset: encoded.length });
  }
  assert.equal(decodeRemainingLength(new Uint8Array([0x80]), 0), null);
});

test('MQTT packet builder dan decoder mendukung UTF-8, multi-paket, dan chunk terpotong', () => {
  const conn = buildConnectPacket({
    clientId: 'ss-test-1',
    will: { topic: 'sevenskop-v1/r/ABCD/host-bye', payload: '1' },
  });
  assert.equal(conn[0], 0x10);

  const sub = buildSubscribePacket(7, ['sevenskop-v1/r/ABCD/in', 'sevenskop-v1/r/ABCD/g/1']);
  assert.equal(sub[0], 0x82);

  const longPayload = JSON.stringify({
    type: 'state',
    note: 'Halo — permainan Ludo dadu ⚄',
    items: Array.from({ length: 40 }, (_, i) => i),
  });
  const pub1 = buildPublishPacket('sevenskop-v1/r/ABCD/g/g-1', longPayload);
  const pub2 = buildPublishPacket('sevenskop-v1/r/ABCD/in', JSON.stringify({ t: 'ack' }));

  const combined = new Uint8Array(pub1.length + pub2.length);
  combined.set(pub1, 0);
  combined.set(pub2, pub1.length);

  // Simulasi frame WebSocket terpotong di tengah paket
  const cut = 25;
  const part1 = decodeMqttPackets(combined.subarray(0, cut));
  assert.equal(part1.packets.length, 0);
  assert.equal(part1.remaining.length, cut);

  const rest = new Uint8Array(part1.remaining.length + (combined.length - cut));
  rest.set(part1.remaining, 0);
  rest.set(combined.subarray(cut), part1.remaining.length);

  const part2 = decodeMqttPackets(rest);
  assert.equal(part2.packets.length, 2);
  assert.equal(part2.remaining.length, 0);
  assert.equal(part2.packets[0].topic, 'sevenskop-v1/r/ABCD/g/g-1');
  assert.equal(part2.packets[0].payload, longPayload);
  assert.equal(part2.packets[1].topic, 'sevenskop-v1/r/ABCD/in');
  assert.deepEqual(JSON.parse(part2.packets[1].payload), { t: 'ack' });
});
