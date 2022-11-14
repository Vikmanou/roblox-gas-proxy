# roblox-gas-proxy

A Google Apps Script web app that relays requests to roblox.com web APIs (catalog, users, followers, and so on). Roblox game servers cannot call roblox.com endpoints through HttpService, so this script runs the request from Google's servers and returns the result as JSON. It is an expanded version of the script from TheNexusAvenger's DevForum tutorial, [Using Google Apps as a api.roblox.com and www.roblox.com proxy](https://devforum.roblox.com/t/using-google-apps-as-a-apirobloxcom-and-wwwrobloxcom-proxy/24585). It adds POST and other methods, header forwarding, response caching, a host allowlist and an optional shared key.

## Setup

### Option A: copy and paste

1. Go to [script.google.com](https://script.google.com) and create a new project
2. Replace the contents of `Code.gs` with [Code.js](https://raw.githubusercontent.com/Vikmanou/roblox-gas-proxy/main/Code.js)
3. Deploy > New deployment > select type Web app
4. Set Execute as to Me and Who has access to Anyone, then Deploy
5. Authorize the script when asked, then copy the Web app URL

After editing the code later, go to Deploy > Manage deployments, edit the deployment and pick New version. The URL keeps serving the old version until you do.

### Option B: clasp

Enable the Apps Script API at [script.google.com/home/usersettings](https://script.google.com/home/usersettings) first.

```sh
npm install -g @google/clasp
clasp login
git clone https://github.com/Vikmanou/roblox-gas-proxy.git
cd roblox-gas-proxy
clasp create --type standalone --title "Roblox proxy"
git checkout -- appsscript.json
clasp push -f
clasp deploy
clasp open-script
```

`clasp create` overwrites `appsscript.json` with Google's default, so the `git checkout` restores the repo's manifest. `clasp deploy` prints the deployment id for the URL.

clasp cannot grant OAuth consent. In the editor that `clasp open-script` opens, select `doGet`, click Run once and authorize. Until then every request fails.

## Usage

### GET

```
<exec url>?q=<url encoded target>&ttl=<seconds>&key=<secret>
```

| Parameter | Required | Meaning |
| --- | --- | --- |
| `q` | yes | Target URL, URL encoded. A double encoded value starting with `https%3A` is also accepted |
| `ttl` | no | Cache the reply for this many seconds |
| `key` | only if `PROXY_KEY` is set | Shared secret |

### POST

Send a JSON object as the body:

| Field | Required | Meaning |
| --- | --- | --- |
| `url` | yes | Target URL |
| `method` | no | `GET`, `POST`, `PATCH`, `PUT` or `DELETE`. Defaults to `GET`. |
| `headers` | no | Object of headers to forward. `Host`, `Content-Length` and `Cookie` are dropped. |
| `body` | no | A string. Everything else is JSON encoded. Ignored for `GET`. `Content-Type` defaults to `application/json` unless set in `headers`. |
| `ttl` | no | Cache the reply for this many seconds. Only applies to `GET` |
| `key` | only if `PROXY_KEY` is set | Shared secret |

### Response

The web app always answers with HTTP 200. Check `result` and `status` in the body instead.

```json
{"result": "success", "status": 200, "response": <parsed JSON or text>}
{"result": "error", "status": 429, "error": "Upstream returned HTTP 429", "response": <parsed JSON or text>}
{"result": "error", "status": 403, "error": "Host is not allowed"}
```

### Caching

Caching is opt in through `ttl`. Only `GET` requests with `ttl` above 0 are cached for at most 21600s (6 hours). Only successful replies are stored and only if they are under ~90,000 characters serialized. The cache key is the target URL alone, so requests that differ only in headers share an entry.

### Luau examples

Wrap the calls in `pcall`s please

GET:

```lua
local HttpService = game:GetService("HttpService")
local PROXY = "https://script.google.com/macros/s/<deployment id>/exec"

local target = "https://users.roblox.com/v1/users/1"
local data = HttpService:JSONDecode(HttpService:GetAsync(PROXY .. "?q=" .. HttpService:UrlEncode(target) .. "&ttl=300"))
if data.result == "success" then
	print(data.response.name)
else
	warn(data.status, data.error)
end
```

POST:

```lua
local HttpService = game:GetService("HttpService")
local PROXY = "https://script.google.com/macros/s/<deployment id>/exec"

local request = HttpService:JSONEncode({
	url = "https://users.roblox.com/v1/usernames/users",
	method = "POST",
	body = { usernames = { "Roblox" }, excludeBannedUsers = true }
})

local data = HttpService:JSONDecode(HttpService:PostAsync(PROXY, request, Enum.HttpContentType.ApplicationJson))
if data.result == "success" then
	print(data.response.data[1].id)
else
	warn(data.status, data.error)
end
```

## Config

- `PROXY_KEY`: Optional. Set in Project Settings > Script Properties. When set, requests without the same `key` get a 401. When unset, anyone with the URL can use the proxy. A key sent with GET is part of the URL, so prefer POST if that matters.
- `ALLOWED_HOSTS`: Constant at the top of `Code.js`. `['roblox.com']` by default. A host matches itself and all of its subdomains, so `roblox.com` covers `users.roblox.com`, `catalog.roblox.com` and so on. Only `https` URLs are accepted.

## Limits

- Public endpoints only. Nothing that needs `.ROBLOSECURITY` works.
- Every request counts against the deploying account's Apps Script quotas, including UrlFetch calls per day. See [Quotas for Google Services](https://developers.google.com/apps-script/guides/services/quotas). All Roblox servers using the URL share that quota and Roblox may rate limit Google's IP ranges.
- Redirects are followed. The redirect target is not checked against `ALLOWED_HOSTS`.

## License

MIT, see [LICENSE](LICENSE).