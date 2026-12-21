# Talon Chrome extension

Open **Extensions > Manage Extensions** in Chrome 120 or later, turn on **Developer mode**, and select **Load unpacked**. Choose this `extension` folder. Reload any open Talon tabs after loading the extension.

The extension works with Talon at `https://talon-lms.vercel.app` and the local app at `http://127.0.0.1:4190`. Start a homework or review block in Talon, then use a listed site for at least two minutes. Return to Talon for the calendar choice, or click the Chrome notification when returning to another page. Readjusting the calendar records a break. Undo is available until the Flight or other saved plans change.

Use the extension popup to add or remove sites. A listed domain includes its subdomains. Chrome asks for access when you add a new domain. Removing an added domain releases its optional permission. The default domains have install-time permissions, and removing them from the list stops timing them.

The extension times only the active tab in the focused Chrome window. It stores the site list and visit timing locally. It sends Talon a visit ID, block ID, start time, and rounded duration. It does not send browsing URLs or tab titles. No time is counted during a break already on the plan.

Run the extension's timing tests with `bun test extension/test` from the repo root.
