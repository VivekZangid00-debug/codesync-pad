const http = require('http');
const { WebSocketServer } = require('ws');
const { setupWSConnection } = require('@y/websocket-server/utils');

const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('Yjs WebSocket Server Running');
});

const wss = new WebSocketServer({ server });
wss.on('connection', setupWSConnection);

server.listen(1234, 'localhost', () => {
  console.log("running at 'localhost' on port 1234");
});

