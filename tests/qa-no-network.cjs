// QA safety net: preload with `node -r` (or import) so nothing under test can reach a live system.
// Every outgoing socket to anything but this computer fails and is written to stderr.
const net = require('net');
const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0', '::ffff:127.0.0.1']);
if (!net.__qaGuarded) {
  net.__qaGuarded = true;
  const original = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const opts = first && typeof first === 'object' ? first : { port: first, host: typeof args[1] === 'string' ? args[1] : 'localhost' };
    const host = String(opts.host || 'localhost');
    if (!opts.path && !LOCAL.has(host)) {
      console.error(`[QA-BLOCKED] outgoing connection to ${host}:${opts.port}`);
      const err = Object.assign(new Error(`QA blocked a connection to ${host}`), { code: 'ECONNREFUSED' });
      process.nextTick(() => this.destroy(err));
      return this;
    }
    return original.apply(this, args);
  };
}
