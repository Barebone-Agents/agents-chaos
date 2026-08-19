'use strict';

class Broadcaster {
  constructor(stateStore) {
    if (!stateStore) {
      throw new Error('Broadcaster requires a StateStore');
    }
    this.clients = new Set();
    this.stateStore = stateStore;
  }

  addClient(res) {
    this.clients.add(res);
    const snapshot = { type: 'snapshot', sessions: this.stateStore.snapshot() };
    try {
      res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
    } catch {
      // dead connection — mirrors broadcast()'s defensive handling below
    }
  }

  removeClient(res) {
    this.clients.delete(res);
  }

  broadcast(event) {
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(payload);
      } catch {
        // dead connection — the server's own 'close' handler removes it separately
      }
    }
  }

  get clientCount() {
    return this.clients.size;
  }
}

module.exports = { Broadcaster };
