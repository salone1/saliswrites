# Salis Writes

Salis Writes is a static website published with GitHub Pages. Public writings are read from a Google Sheet through Google Apps Script. The unlinked admin page uses Google Sign-In; the Apps Script verifies the signed-in email before accepting any edit or delete request.

## Set up the Google writing store

You no longer need to create a Sheet or copy its ID. Do these one-time steps:

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), configure the OAuth consent screen and create an OAuth **Web application** client. Add `https://salone1.github.io` to **Authorized JavaScript origins** and add `lonesalis4@gmail.com` as a test user if the consent screen is in testing mode. The client ID you supplied is already configured in the site and Apps Script; no client secret is needed.
2. At [script.google.com](https://script.google.com/), create a project, replace its `Code.gs` with [`apps-script/Code.gs`](./apps-script/Code.gs), and save it. If you already saved an earlier copy, replace it with this updated version.
3. Run `setupSheet()` and approve access. It creates the Sheet and imports the current writings; find the Sheet URL in the execution log. Admin access is restricted to `lonesalis4@gmail.com`.
4. Deploy → **New deployment** → **Web app**. Choose **Execute as: Me** and **Who has access: Anyone**. Deploy, approve access, and copy the URL ending in `/exec`.
5. Send that `/exec` URL to me and I can finish the site config, or paste it into `apiUrl` in [`assets/config.js`](./assets/config.js) yourself.
6. When updating an existing site, replace the Apps Script project with [`apps-script/Code.gs`](./apps-script/Code.gs), then open **Deploy → Manage deployments**, edit the web app deployment, select **New version**, and deploy. Keep the existing web app access settings.

The sheet contains all public writings; saving in the admin panel publishes immediately. Never store drafts or private material in this sheet. Admin access is restricted to `lonesalis4@gmail.com` in `apps-script/Code.gs`. The admin URL is intentionally omitted from the public menu, but server-side account verification is the security boundary.

GitHub Pages publishes website updates automatically. This update also changes Apps Script caching and allows titleless ghazals, so publish a new Apps Script web app version as described above for those changes to take effect.

## Publish with GitHub Pages

1. In the repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
2. Push to the `main` branch. [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) publishes the site. The public home page and `private/` admin page are hosted by GitHub Pages; `private/` is not a security boundary—the server-side Google account check is.
3. Visit the Pages URL and test the public list and `/private/` admin page.

## Admin and sharing

The admin form accepts Urdu or English writing, including poems, ghazals, couplets, nazms, books, quotes, and articles. It generates an ID, date, and an excerpt when one is not supplied. Ghazals may be published without a title; other forms require one. It supports editing and deleting published entries. Urdu text is displayed right-to-left. Share buttons create a branded PNG with a subtle, repeated watermark; the font automatically shrinks to fit longer works. Extremely long writing that still exceeds the image limit must be shortened before sharing. Public writings are cached in the browser for five minutes and refreshed in the background, while the Apps Script also caches sheet reads briefly to speed up repeat page loads.

The public footer displays unique browser visitors (counted once per browser profile) and each writing page has a like toggle. Counts are stored in an `Engagement` tab in the same spreadsheet and refreshed every 15 seconds. The visitor ID is a random value stored locally; it does not identify a person, and clearing browser storage or switching devices creates a new visitor. These anonymous counts are approximate, not fraud-proof analytics. To enable the counters, replace the deployed Apps Script project's `Code.gs` with [`apps-script/Code.gs`](./apps-script/Code.gs), save, and deploy a **New version** of the existing web app. The `Engagement` tab is created automatically in the spreadsheet referenced by `SHEET_ID`; do not run `setupSheet()` for this change.
