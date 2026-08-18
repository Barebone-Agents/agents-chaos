'use strict';

class Broadcaster {
  constructor() {
    this.clients = new Set();
  }

  addClient(res) {
    this.clients.add(res);
  }

  removeClient(res) {
    this.clients.delete(res);
  }

  broadcast(event) {
    const payload = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of this.clients) {
      res.write(payload);
    }
  }

  get clientCount() {
    return this.clients.size;
  }
}

module.exports = { Broadcaster };
