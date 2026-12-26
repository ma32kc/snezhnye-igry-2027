// Browser-only transport. Public MQTT brokers carry opaque authenticated packets.
// No retained publishes, user credentials, storage or third-party scripts.
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const utf8 = new TextEncoder(), text = new TextDecoder();
const random = n => crypto.getRandomValues(new Uint8Array(n));
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const MAX = 65536;
const PROBE_TTL = 25000;
const PEER_TIMEOUT = 30000;
// Keep delivery cursors across a close()/connect() on the same page. This only
// stores ephemeral sender ids and counters, never a secret or message body.
const cursors = new Map();

function join(...pieces) {
  const out = new Uint8Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const piece of pieces) { out.set(piece, at); at += piece.length; }
  return out;
}

// MQTT 3.1.1 clean sessions, QoS 0. Delivery acknowledgements and retries
// happen end-to-end, across both routes, never at the expense of the broker.
function string(s) {
  const bytes = utf8.encode(s);
  return join([bytes.length >> 8, bytes.length & 255], bytes);
}
function packet(type, ...body) {
  const header = [type];
  let n = body.reduce((n, b) => n + b.length, 0);
  do {
    const digit = n % 128;
    n = Math.floor(n / 128);
    header.push(digit | (n ? 128 : 0));
  } while (n);
  return join(header, ...body);
}

function channel(url, input, output, receive, changed) {
  let socket, closed = false, subscribed = false, retry, deadline, pulse;
  let failures = 0, lastReply = 0;
  const topic = string(output);
  function reset() {
    clearTimeout(deadline);
    clearTimeout(retry);
    clearInterval(pulse);
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      try { socket.close(); } catch {}
      socket = null;
    }
    if (subscribed) { subscribed = false; changed(); }
  }
  function failed() {
    reset();
    if (!closed) retry = setTimeout(open, Math.min(20000, 800 * 2 ** Math.min(failures++, 5)) + Math.random() * 600);
  }
  function open() {
    if (closed) return;
    reset();
    let tail = new Uint8Array(), accepted = false;
    try { socket = new WebSocket(url, 'mqtt'); } catch { failed(); return; }
    socket.binaryType = 'arraybuffer';
    deadline = setTimeout(failed, 14500);
    socket.onclose = socket.onerror = failed;
    socket.onopen = () => {
      // Protocol version 4, clean session, keepalive 45 s, anonymous random ID.
      socket.send(packet(0x10, string('MQTT'), [4, 2, 0, 45], string('g' + hex(random(11)))));
    };
    function process(type, data) {
      if (type === 0x20 && !accepted) {
        if (data.length !== 2 || data[1] !== 0) throw Error();
        accepted = true;
        socket.send(packet(0x82, [0, 1], string(input), [0]));
      } else if (type === 0x90 && accepted && !subscribed) {
        if (data.length !== 3 || data[0] !== 0 || data[1] !== 1 || data[2] !== 0) throw Error();
        clearTimeout(deadline);
        failures = 0;
        subscribed = true;
        lastReply = Date.now();
        pulse = setInterval(() => {
          if (Date.now() - lastReply > 36000 || socket.readyState !== 1) return failed();
          socket.send(new Uint8Array([0xc0, 0]));
        }, 15500);
        changed();
      } else if (type === 0xd0) {
        lastReply = Date.now();
      } else if (type === 0x30 && subscribed) {
        // Never consume a retained broker value or traffic on a different topic.
        const n = data[0] * 256 + data[1];
        if (n === input.length && text.decode(data.subarray(2, 2+n)) === input) receive(data.slice(2+n));
      }
    }
    socket.onmessage = ({ data }) => {
      try {
        if (!(data instanceof ArrayBuffer) || data.byteLength > 4 * MAX) throw Error();
        // WebSocket and MQTT packet boundaries need not coincide.
        const bytes = tail.length ? join(tail, new Uint8Array(data)) : new Uint8Array(data);
        let at = 0;
        while (at < bytes.length) {
          let pos = at + 1, len = 0, mult = 1, digit;
          do {
            if (pos >= bytes.length) { tail = bytes.slice(at); return; }
            if (mult > 2097152) throw Error();
            digit = bytes[pos++];
            len += (digit & 127) * mult;
            mult *= 128;
          } while (digit & 128);
          if (len > MAX + 1024) throw Error();
          if (pos + len > bytes.length) { tail = bytes.slice(at); return; }
          process(bytes[at], bytes.subarray(pos, pos + len));
          at = pos + len;
        }
        tail = new Uint8Array();
      } catch { failed(); }
    };
  }
  open();
  return {
    ready: () => subscribed && socket?.readyState === 1,
    publish(bytes) {
      if (subscribed && socket?.readyState === 1 && socket.bufferedAmount < 512 * 1024) {
        socket.send(packet(0x30, topic, bytes));
      }
    },
    wake() {
      if (!socket || socket.readyState > 1 || (subscribed && Date.now() - lastReply > 36000)) open();
    },
    close() { closed = true; reset(); }
  };
}

export function connect({ role, secret, onMessage, onStatus }) {
  if (!['tv', 'host'].includes(role) || !/^[A-Za-z0-9_-]{43}$/.test(secret))
    throw new TypeError('Invalid connection settings');
  if (!globalThis.crypto?.subtle) throw new Error('Для связи требуется HTTPS');
  const raw = Uint8Array.from(atob(secret.replace(/-/g, '+').replace(/_/g, '/') + '='), c => c.charCodeAt(0));
  const id = hex(random(12)), other = role === 'tv' ? 'host' : 'tv';
  const started = Date.now();
  const domain = part => utf8.encode('family-link/v1/' + part);
  const tx = domain('from/' + role), rx = domain('from/' + other);
  const topic = async who => 'fl1/' + hex(new Uint8Array(await crypto.subtle.digest('SHA-256', join(domain('in/' + who + '/'), raw))));
  const pending = new Map(), waiting = new Map(), probes = new Map(), seen = new Set();
  const routes = [], retired = new Set();
  let key, peer, peerStarted = 0, heartbeat, receipt, sent = 0, received = 0, lastProof = 0, lastPing = 0;
  let linked = false, closed = false;

  function status(up) {
    if (linked === up) return;
    linked = up;
    onStatus?.(up);
  }
  function available() { return routes.some(r => r.ready()); }

  // AES-GCM: a new 96-bit nonce for every encryption. Bind sender direction
  // to the authentication tag. Only the encrypted bytes go to the relays.
  async function transmit(frame, farewell = false) {
    if (!key || !available() || (closed && !farewell)) return;
    const iv = random(12);
    const bytes = utf8.encode(JSON.stringify({ from:id, started, ...frame }));
    const encrypted = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:tx}, key, bytes);
    if (closed && !farewell) return;
    const packetBytes = join(iv, new Uint8Array(encrypted));
    for (const r of routes) r.publish(packetBytes);
  }
  function ping() {
    if (!available() || closed) return;
    const challenge = hex(random(12));
    lastPing = Date.now();
    probes.set(challenge, lastPing);
    transmit({ kind:'ping', challenge });
  }
  function flush(now) {
    if (!linked || closed || !available()) return;
    let budget = 12;
    for (const [seq, item] of pending) {
      if (!budget--) break;
      if (now - item.last >= 1650) {
        item.last = now;
        transmit({ kind:'data', to:peer, seq, body:item.body });
      }
    }
  }
  function handle(f) {
    if (!f || !/^[0-9a-f]{24}$/.test(f.from) || f.from === id || closed) return;
    const now = Date.now();
    // Each encrypted room has its own role-specific topic. Screen snapshots
    // can arrive before peer negotiation and are safe to apply by revision.
    if(f.kind==='screen'){
      onMessage?.(f.body);
      return;
    }
    if(retired.has(f.from)) return;
    if (f.kind === 'ping') {
      if (!/^[0-9a-f]{24}$/.test(f.challenge)) return;
      // Start a reloaded peer at the earliest message still awaiting a receipt.
      const base = pending.size ? pending.keys().next().value - 1 : sent;
      transmit({ kind:'pong', to:f.from, challenge:f.challenge, base });
      if ((!linked || peer !== f.from) && now - lastPing > 250) ping();
      return;
    }
    if (f.to !== id) return;
    // Interactive game commands are independently retried by the application.
    // They never wait for an earlier missing transport sequence number.
    if (f.kind === 'direct' && peer === f.from) {
      lastProof = now;
      onMessage?.(f.body);
      return;
    }
    if (f.kind === 'pong') {
      if (!probes.has(f.challenge) || now - probes.get(f.challenge) > PROBE_TTL) return;
      const stamp = Number.isSafeInteger(f.started) ? f.started : 0;
      if (peer !== f.from) {
        // A newly opened phone page can replace the old QR preview/tab.
        // Delayed replies from older tabs must not take the session back.
        if (linked && stamp <= peerStarted && now - lastProof <= PEER_TIMEOUT) return;
        if (!Number.isSafeInteger(f.base) || f.base < 0) return;
        if(peer) retired.add(peer);
        peer = f.from;
        peerStarted = stamp;
        received = Math.max(f.base, cursors.get(peer) || 0);
        clearTimeout(receipt);
        receipt = null;
        waiting.clear();
        for (const item of pending.values()) item.last = 0;
        if(linked) onStatus?.(true);
      }
      probes.delete(f.challenge);
      const first = !linked;
      lastProof = now;
      if (first) for (const item of pending.values()) item.last = 0;
      status(true);
      flush(now);
      return;
    }
    if (peer !== f.from) return;
    if (f.kind === 'bye') {
      retired.add(f.from);
      if (Number.isSafeInteger(f.seq) && f.seq <= sent)
        for (const seq of pending.keys()) if (seq <= f.seq) pending.delete(seq);
      // Browser handoffs (QR scanner to Safari/Chrome) can emit a goodbye
      // before the replacement page connects. Give it time to reconnect.
      lastProof = now;
      return;
    }
    if (!Number.isSafeInteger(f.seq) || f.seq < 1) return;
    if (f.kind === 'ack' && f.seq <= sent) {
      lastProof = now;
      for (const seq of pending.keys()) if (seq <= f.seq) pending.delete(seq);
      flush(now);
    } else if (f.kind === 'data' && f.seq <= received + 128) {
      lastProof = now;
      if (f.seq > received) waiting.set(f.seq, f.body);
      while (waiting.has(received+1) && !closed) {
        const body = waiting.get(++received);
        waiting.delete(received);
        cursors.set(peer, received);
        if (cursors.size > 24) cursors.delete(cursors.keys().next().value);
        onMessage?.(body);
      }
      if (received && !receipt && !closed) {
        receipt = setTimeout(() => {
          receipt = null;
          transmit({ kind:'ack', to:peer, seq:received });
        }, 55);
      }
    }
  }
  async function receive(bytes) {
    if (closed || bytes.length < 29 || bytes.length > MAX + 512) return;
    const iv = bytes.subarray(0,12), mark = hex(iv);
    if (seen.has(mark)) return;
    let frame;
    try {
      const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv, additionalData:rx}, key, bytes.subarray(12));
      frame = JSON.parse(text.decode(plain));
    } catch { return; }
    if (closed || seen.has(mark)) return;
    seen.add(mark);
    if (seen.size > 2048) seen.delete(seen.values().next().value);
    handle(frame);
  }

  function tick() {
    if (closed) return;
    const now = Date.now();
    for (const [probe, t] of probes) if (now - t > PROBE_TTL) probes.delete(probe);
    // Both routes can briefly reconnect. Keep the session until the peer
    // itself has been silent for a sustained interval.
    if (linked && now - lastProof > PEER_TIMEOUT) status(false);
    if (now - lastPing >= (linked ? 3500 : 1400)) ping();
    flush(now);
  }
  function changed() {
    if (closed) return;
    if (available()) ping();
  }
  function wake() {
    if (closed) return;
    for (const route of routes) route.wake();
    tick(); ping();
  }
  function visibility() { if (!document.hidden) wake(); }
  Promise.all([
    crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt','decrypt']),
    topic(role), topic(other)
  ]).then(([aes, input, output]) => {
    raw.fill(0);
    if (closed) return;
    key = aes;
    for (const url of BROKERS) routes.push(channel(url, input, output, receive, changed));
    heartbeat = setInterval(tick, 400);
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
    document.addEventListener('visibilitychange', visibility);
  });
  return {
    broadcast(obj){
      if(closed||!available())return false;
      transmit({kind:'screen',body:obj}).catch(()=>{});
      return true;
    },
    direct(obj) {
      if (closed || !peer || !available()) return false;
      transmit({kind:'direct',to:peer,body:obj}).catch(()=>{});
      return true;
    },
    send(obj) {
      if (closed || pending.size >= 256) return false;
      const json = JSON.stringify(obj);
      if (!json || utf8.encode(json).length > MAX) return false;
      pending.set(++sent, {body:JSON.parse(json), last:0});
      flush(Date.now());
      return true;
    },
    close() {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      clearTimeout(receipt);
      window.removeEventListener('online', wake);
      window.removeEventListener('pageshow', wake);
      document.removeEventListener('visibilitychange', visibility);
      const stop = () => routes.forEach(r => r.close());
      if (peer) transmit({ kind:'bye', to:peer, seq:received }, true).then(() => setTimeout(stop, 250), stop);
      else stop();
      pending.clear();waiting.clear();probes.clear();
      status(false);
    }
  };
}
