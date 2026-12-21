// PM2 app declaration for the Zone server (Zone → Webhosting → PM2 and Node.js → Add application → this file).
// The app must listen on the webhost's loopback IP (Zone → System information → Loopback IP).
module.exports = {
  apps: [
    {
      name: 'selfscan',
      cwd: __dirname,
      script: 'server.js',
      // interpreter-placeholder
      node_args: '--env-file=.env.production',
      env: { NODE_ENV: 'production', PORT: '3100', HOSTNAME: '127.2.120.117' },
      max_memory_restart: '450M',
    },
  ],
};
