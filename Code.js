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
 *
 * Every reply is JSON:
 *   {"result": "success", "status": 200, "response": <parsed JSON or text>}
 *   {"result": "error",   "status": 429, "error": "...", "response": <body>}
 */

function doGet(e) {
    const params = (e && e.parameter) || {};
    return respond(handle({
        url: params.q,
        method: 'GET'
    }));
}

function handle(request) {
    const url = normalizeUrl(request.url);
    if (!url) {
        return failure(400, 'Missing or malformed url (https only)');
    }
    return fetchUpstream(url, request.method);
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

function parseHost(url) {
    const match = /^https:\/\/([a-z0-9.-]+)(?::\d+)?(?:[\/?#]|$)/i.exec(url);
    return match ? match[1].toLowerCase() : null;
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