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
 */

function doGet(e) {
    const response = UrlFetchApp.fetch(e.parameter.q, { muteHttpExceptions: true });
    return respond({
        status: response.getResponseCode(),
        response: response.getContentText()
    });
}

function respond(output) {
    return ContentService
        .createTextOutput(JSON.stringify(output))
        .setMimeType(ContentService.MimeType.JSON);
}