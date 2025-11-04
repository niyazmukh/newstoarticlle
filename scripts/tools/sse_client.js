const http = require('http');

const url = 'http://localhost:3001/api/run-agent-stream?topicQuery=testing+event+stream';

http.get(url, (res) => {
  res.setEncoding('utf8');
  res.on('data', (chunk) => {
    process.stdout.write(chunk);
  });
  res.on('end', () => {
    console.log('\n--- connection ended ---');
  });
}).on('error', (err) => {
  console.error('Request error:', err.message);
});
