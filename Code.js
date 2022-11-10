/**
 * Roblox API proxy for Google Apps Script.
 *
 * Roblox game servers cannot call roblox.com endpoints directly, so this web
 * app relays the request through Google's servers.
 *
 * Inspired by TheNexusAvenger's tutorial:
 * https://devforum.roblox.com/t/using-google-apps-as-a-apirobloxcom-and-wwwrobloxcom-proxy/24585
 *
 * GET <exec url>?q=<url encoded target>
 * POST <exec url>  body: {"url", "method"}
 *
 * Every reply is JSON:
 *   {"result": "success", "status": 200, "response": <parsed JSON or text>}
 *   {"result": "error",   "status": 429, "error": "...", "response": <body>}
 */

const ALLOWED_HOSTS = ['roblox.com'];
const ALLOWED_METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'];

function doGet(e) {
    const params = (e && e.parameter) || {};
    return respond(handle({
        url: params.q,
        method: 'GET'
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

    return fetchUpstream(url, method);
}

function fetchUpstream(url, method) {
    const response = UrlFetchApp.fetch(url, {
        method: method.toLowerCase(),
        muteHttpExceptions: true
    });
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

function normalizeUrl(raw) {
    if (typeof raw !== 'string') {
        return null;
    }
    const url = raw.trim();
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

function parseBody(text) {
    try {
        return JSON.parse(text);
    } catch (err) {
        return text;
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