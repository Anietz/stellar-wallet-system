import dotenv from 'dotenv';
import { Networks } from '@stellar/stellar-sdk';

// Load environment variables
dotenv.config();

export interface Config {
    port: number;
    nodeEnv: string;
    apiKey: string;
    corsOrigins: string[] | false;
    stellar: {
        network: string;
        horizonUrl: string;
        friendbotUrl: string;
        txTimeoutSeconds: number;
    };
    rateLimit: {
        windowMs: number;
        max: number;
    };
    logging: {
        level: string;
    };
}

/**
 * Minimum acceptable API key length. Short keys are brute-forceable, and the
 * whole API sits behind this single shared secret.
 */
export const MIN_API_KEY_LENGTH = 32;

/**
 * Network passphrases the SDK actually supports. The passphrase is part of the
 * signed payload, so an incorrect one silently produces unusable signatures.
 */
const NETWORK_PASSPHRASES: Record<string, string> = {
    public: Networks.PUBLIC,
    mainnet: Networks.PUBLIC,
    testnet: Networks.TESTNET,
    futurenet: Networks.FUTURENET,
    sandbox: Networks.SANDBOX,
    standalone: Networks.STANDALONE,
};

function parseCorsOrigins(raw: string | undefined): string[] | false {
    if (!raw || raw.trim() === '') {
        // Default to no cross-origin access. This API authenticates with a static
        // shared secret that a browser cannot hold safely, so there is no
        // legitimate browser client to allow by default.
        return false;
    }
    return raw.split(',').map((o) => o.trim()).filter((o) => o.length > 0);
}

function parseIntOr(raw: string | undefined, fallback: number): number {
    const parsed = parseInt(raw ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const config: Config = {
    port: parseIntOr(process.env.PORT, 3000),
    nodeEnv: process.env.NODE_ENV || 'development',
    // No default: an unset API key must fail startup, not silently open the API.
    apiKey: process.env.API_KEY || '',
    corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS),
    stellar: {
        network: (process.env.STELLAR_NETWORK || 'testnet').toLowerCase(),
        horizonUrl: process.env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org',
        friendbotUrl: process.env.STELLAR_FRIENDBOT_URL || 'https://friendbot.stellar.org',
        // Signing now happens client-side between build and submit, so the
        // timebound must allow for a human confirming in a wallet.
        txTimeoutSeconds: parseIntOr(process.env.STELLAR_TX_TIMEOUT_SECONDS, 300),
    },
    rateLimit: {
        windowMs: parseIntOr(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
        max: parseIntOr(process.env.RATE_LIMIT_MAX, 100),
    },
    logging: {
        level: process.env.LOG_LEVEL || 'info',
    },
};

/**
 * Resolve the network passphrase for the configured network.
 * Throws on an unrecognized network rather than guessing.
 */
export function getNetworkPassphrase(network: string = config.stellar.network): string {
    const passphrase = NETWORK_PASSPHRASES[network.toLowerCase()];
    if (!passphrase) {
        throw new Error(
            `Unknown STELLAR_NETWORK "${network}". Supported: ${Object.keys(NETWORK_PASSPHRASES).join(', ')}`
        );
    }
    return passphrase;
}

/**
 * Validate required configuration. Called at startup so misconfiguration fails
 * loudly and immediately rather than at first request.
 */
export function validateConfig(): void {
    // Tests supply their own short fixture key via tests/setup.ts.
    const enforceKeyStrength = config.nodeEnv !== 'test';

    if (!config.apiKey) {
        throw new Error('API_KEY must be set. Generate one with: openssl rand -hex 32');
    }

    if (enforceKeyStrength && config.apiKey.length < MIN_API_KEY_LENGTH) {
        throw new Error(
            `API_KEY must be at least ${MIN_API_KEY_LENGTH} characters ` +
            `(got ${config.apiKey.length}). Generate one with: openssl rand -hex 32`
        );
    }

    // Throws on an unsupported network name.
    const passphrase = getNetworkPassphrase();

    // Guard against a testnet passphrase paired with a pubnet Horizon, which
    // would produce transactions that fail signature verification.
    const horizon = config.stellar.horizonUrl.toLowerCase();
    const horizonLooksTestnet = horizon.includes('testnet');
    const usingPublic = passphrase === Networks.PUBLIC;

    if (usingPublic && horizonLooksTestnet) {
        throw new Error(
            `STELLAR_NETWORK is "${config.stellar.network}" but STELLAR_HORIZON_URL points at testnet. ` +
            'Signatures would be rejected; check your configuration.'
        );
    }

    if (!usingPublic && !horizonLooksTestnet && horizon.includes('horizon.stellar.org')) {
        throw new Error(
            `STELLAR_NETWORK is "${config.stellar.network}" but STELLAR_HORIZON_URL points at mainnet. ` +
            'Signatures would be rejected; check your configuration.'
        );
    }
}

export default config;
