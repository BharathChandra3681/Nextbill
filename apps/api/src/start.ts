/**
 * Production entry point (`pnpm start`). Sets NODE_ENV here instead of in package.json
 * (`NODE_ENV=production …` does not work in the Windows shell), then starts the server.
 */
process.env.NODE_ENV = 'production';
await import('./index');

export {};
