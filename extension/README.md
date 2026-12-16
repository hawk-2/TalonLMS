# Talon Focus extension

## Load and pair

1. Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and select this `extension` folder. Chrome 120 or later is required for 30-second alarms.
2. Open the extension's Settings. Enter the gateway origin (including scheme and port, if any), your team code, and the student ID copied from Talon's Settings. Edit the domain list and save. Grant the requested site permissions. Re-save after changing the list or gateway.
3. Add the exact extension origin shown on `chrome://extensions` (for example `chrome-extension://<extension-id>`) to the gateway's comma-separated `TALON_GATEWAY_WEB_ORIGINS` environment variable, then restart the gateway. This permits CORS requests from the extension. The ID may change if the extension is reloaded from a different location.
4. Start a focus session in Talon. The extension checks approximately every 30 seconds. The popup shows connection and session status.

The extension requests only the configured gateway and blocklisted domains at runtime, for both HTTP and HTTPS on blocked domains. The manifest declares broad optional host permissions to allow arbitrary user-selected domains; they are not granted until approved. Blocking covers top-level navigation to each domain and its subdomains. Chrome's restricted pages cannot be redirected.

A break uses 5, 10, or 15 minutes of a 30-minute local calendar-day allowance. The extension stores unlock timestamps and durations locally; there is no server route for them yet, so this allowance is separate from Talon and other devices and is not reflected in scoring. It also stores the team code locally in Chrome's extension storage. Removing extension data resets the local allowance. If the gateway cannot be reached, existing blocks are removed after at most five minutes since the last successful response, subject to Chrome's alarm scheduling. The gateway must be reachable for blocking to resume.
