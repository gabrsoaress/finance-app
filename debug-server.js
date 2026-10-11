const express = require('express');
const app = express();

app.use(express.json());

app.get('/api/webhooks/whatsapp', (req, res) => {
  console.log('GET WEBHOOK VERIFICATION:', req.query);
  res.send(req.query['hub.challenge']);
});

app.post('/api/webhooks/whatsapp', (req, res) => {
  console.log('--- POST WEBHOOK RECEIVED ---');
  console.log(JSON.stringify(req.body, null, 2));
  console.log('-----------------------------');
  res.sendStatus(200);
});

app.listen(8080, () => {
  console.log('DEBUG SERVER LISTENING ON 8080');
});
