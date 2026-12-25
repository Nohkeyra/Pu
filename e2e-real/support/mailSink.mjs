/**
 * A mail server for the real-stack tests only. It accepts every message from the app over
 * SMTP and shows them over HTTP, so a test can open the mail a customer would get. Nothing
 * leaves this machine.
 */
import { createServer as createHttpServer } from 'node:http';
import { createServer } from 'node:net';

const [smtpPort, httpPort] = process.argv.slice(2).map(Number);
const messages = [];

createServer((socket) => {
  let buffer = '';
  let receiving = false;
  let to = [];
  const say = (line) => socket.write(`${line}\r\n`);
  socket.on('error', () => {});
  socket.setEncoding('utf8');
  say('220 mail-sink');
  socket.on('data', (chunk) => {
    buffer += chunk;
    for (;;) {
      const end = buffer.indexOf(receiving ? '\r\n.\r\n' : '\r\n');
      if (end < 0) return;
      const text = buffer.slice(0, end);
      buffer = buffer.slice(end + (receiving ? 5 : 2));
      if (receiving) {
        receiving = false;
        messages.push({ to, raw: text });
        to = [];
        say('250 OK');
      } else if (/^EHLO/i.test(text)) say('250-mail-sink\r\n250 AUTH PLAIN');
      else if (/^AUTH/i.test(text)) say('235 OK');
      else if (/^RCPT TO:/i.test(text)) { to.push(text.match(/<(.*)>/)?.[1]); say('250 OK'); }
      else if (/^DATA/i.test(text)) { receiving = true; say('354 Go on'); }
      else if (/^QUIT/i.test(text)) { say('221 Bye'); socket.end(); }
      else say('250 OK');
    }
  });
}).listen(smtpPort, '127.0.0.1');

createHttpServer((_req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(messages));
}).listen(httpPort, '127.0.0.1');
