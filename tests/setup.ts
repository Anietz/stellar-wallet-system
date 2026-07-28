// Test setup file
// Set test environment variables.
//
// Note: dotenv does not override already-set variables, so these values win over
// any local .env. Do not add `override: true` anywhere or tests will pick up
// developer configuration.
process.env.NODE_ENV = 'test';
process.env.API_KEY = 'test-api-key-0123456789abcdef0123456789abcdef';
process.env.STELLAR_NETWORK = 'testnet';
process.env.STELLAR_HORIZON_URL = 'https://horizon-testnet.stellar.org';
process.env.STELLAR_FRIENDBOT_URL = 'https://friendbot.stellar.org';
process.env.LOG_LEVEL = 'error'; // Reduce logging noise in tests

// Rate limits high enough not to trip during a test run.
process.env.RATE_LIMIT_MAX = '10000';

// Increase timeout for network operations
jest.setTimeout(30000);
