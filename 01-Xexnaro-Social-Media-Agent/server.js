const { start } = require('./src/service');
start()
  .then(({ baseUrl }) => console.log(`\nXexnaro poster generator running -> ${baseUrl.replace('127.0.0.1', 'localhost')}\n`))
  .catch(error => {
    console.error(`\nCould not start the Xexnaro poster generator: ${error.message}`);
    process.exitCode = 1;
  });
