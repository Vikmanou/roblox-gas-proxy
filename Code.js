/**
 * Roblox API proxy for Google Apps Script.
 *
 * Roblox game servers cannot call roblox.com endpoints directly, so this web
 * app relays the request through Google's servers.
 *
 * Inspired by TheNexusAvenger's tutorial:
 * https://devforum.roblox.com/t/using-google-apps-as-a-apirobloxcom-and-wwwrobloxcom-proxy/24585
 *
 * GET <exec url>?q=<url encoded target>[&ttl=<seconds>][&key=<secret>]
 * POST <exec url>  body: {"url", "method", "headers", "body", "ttl", "key"}
 *
 * Every reply is JSON:
 *   {"result": "success", "status": 200, "response": <parsed JSON or text>}
 *   {"result": "error",   "status": 429, "error": "...", "response": <body>}
 *
 * Optional: set a PROXY_KEY script property (Project Settings > Script
 * Properties) to reject callers that do not send the same key.
 */

const ALLOWED_HOSTS = ['roblox.com'];
const ALLOWED_METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'];
const MAX_TTL_SECONDS = 21600; // CacheService hard limit
const MAX_CACHED_CHARS = 90000; // CacheService rejects values over 100KB
const BLOCKED_HEADERS = ['host', 'content-length', 'cookie'];

function doGet(e) {
    const params = (e && e.parameter) || {};
    return respond(handle({
        url: params.q,
        method: 'GET',
        ttl: params.ttl,
        key: params.key
    }));
}

function doPost(e) {
    let request;
    try {
        request = JSON.parse(e.postData.contents);
    } catch (err) {
        return respond(failure(400, 'Request body must be JSON'));
    }
    if (request === null || typeof request !== 'object') {
        return respond(failure(400, 'Request body must be a JSON object'));
    }
    return respond(handle(request));
}

function handle(request) {
    try {
        if (!isAuthorized(request.key)) {
            return failure(401, 'Invalid or missing key');
        }

        const url = normalizeUrl(request.url);
        if (!url) {
            return failure(400, 'Missing or malformed url (https only)');
        }
        if (!isAllowedHost(url)) {
            return failure(403, 'Host is not allowed');
        }

        const method = String(request.method || 'GET').toUpperCase();
        if (ALLOWED_METHODS.indexOf(method) === -1) {
            return failure(405, 'Method not allowed: ' + method);
        }

        const ttl = method === 'GET' ? clampTtl(request.ttl) : 0;
        const cacheKey = ttl > 0 ? toCacheKey(url) : null;
        if (cacheKey) {
            const cached = CacheService.getScriptCache().get(cacheKey);
            if (cached) {
                return JSON.parse(cached);
            }
        }

        const output = fetchUpstream(url, method, request.headers, request.body);
        if (cacheKey && output.result === 'success') {
            store(cacheKey, output, ttl);
        }
        return output;
    } catch (err) {
        console.error(err);
        return failure(502, 'Unable to fetch: ' + err);
    }
}

function fetchUpstream(url, method, headers, body) {
    const options = {
        method: method.toLowerCase(),
        headers: sanitizeHeaders(headers),
        muteHttpExceptions: true
    };

    if (body !== undefined && body !== null && method !== 'GET') {
        options.payload = typeof body === 'string' ? body : JSON.stringify(body);
        if (!hasHeader(options.headers, 'content-type')) {
            options.contentType = 'application/json';
        }
    }

    const response = UrlFetchApp.fetch(url, options);
    const status = response.getResponseCode();
    const parsed = parseBody(response.getContentText());

    if (status >= 200 && status < 300) {
        return { result: 'success', status: status, response: parsed };
    }
    return {
        result: 'error',
        status: status,
        error: 'Upstream returned HTTP ' + status,
        response: parsed
    };
}

function isAuthorized(key) {
    const expected = PropertiesService.getScriptProperties().getProperty('PROXY_KEY');
    return !expected || key === expected;
}

// Apps Script already decodes query parameters once. Callers written for the original script may have encoded twice, so that case is unwrapped here
function normalizeUrl(raw) {
    if (typeof raw !== 'string') {
        return null;
    }
    let url = raw.trim();
    if (/^https%3A/i.test(url)) {
        url = decodeURIComponent(url);
    }
    return parseHost(url) ? url : null;
}

// Returns the lowercase host of a URL or null. The character class rejects userinfo and backslash tricks such as https://roblox.com@bad.com
function parseHost(url) {
    const match = /^https:\/\/([a-z0-9.-]+)(?::\d+)?(?:[\/?#]|$)/i.exec(url);
    return match ? match[1].toLowerCase() : null;
}

function isAllowedHost(url) {
    const host = parseHost(url);
    return ALLOWED_HOSTS.some(function (allowed) {
        return host === allowed || host.endsWith('.' + allowed);
    });
}

function sanitizeHeaders(headers) {
    const clean = {};
    if (headers === null || typeof headers !== 'object') {
        return clean;
    }
    Object.keys(headers).forEach(function (name) {
        if (BLOCKED_HEADERS.indexOf(name.toLowerCase()) === -1) {
            clean[name] = String(headers[name]);
        }
    });
    return clean;
}

function hasHeader(headers, name) {
    return Object.keys(headers).some(function (key) {
        return key.toLowerCase() === name;
    });
}

function parseBody(text) {
    try {
        return JSON.parse(text);
    } catch (err) {
        return text;
    }
}

function clampTtl(ttl) {
    const seconds = Math.floor(Number(ttl));
    if (!isFinite(seconds) || seconds <= 0) {
        return 0;
    }
    return Math.min(seconds, MAX_TTL_SECONDS);
}

// Cache keys are capped at 250 characters, so the URL is hashed
function toCacheKey(url) {
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, url);
    return 'proxy:' + Utilities.base64EncodeWebSafe(digest);
}

function store(cacheKey, output, ttl) {
    const serialized = JSON.stringify(output);
    if (serialized.length <= MAX_CACHED_CHARS) {
        CacheService.getScriptCache().put(cacheKey, serialized, ttl);
    }
}

function failure(status, message) {
    return { result: 'error', status: status, error: message };
}

function respond(output) {
    return ContentService
        .createTextOutput(JSON.stringify(output))
        .setMimeType(ContentService.MimeType.JSON);
}