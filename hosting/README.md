# Host Nubo PDF

Use a dedicated HTTPS origin. Test with the built-in guide first. Keep the production site unchanged until the chosen candidate has passed the release checks. This package contains no document server, visitor analytics or sign-in service. The hosting provider can still log requests, issue cookies or modify responses.

## Build and verify the packages

From the Git checkout at the chosen revision, use Node.js 24 and Python 3.11 or newer.

```sh
npm ci
npm run build
python3 scripts/package-host.py
(cd host-package && sha256sum -c SHA256SUMS)
```

Both archives contain the same web app. Each ZIP comment records the source commit. The checksums detect transfer mistakes. Verify the source and provenance separately. Keep the ZIPs, checksum list, configuration and source outside the public directory.

## Managed static hosting

Use the **Web** archive for a host that processes `_headers`, such as Cloudflare Pages or Netlify. Upload the ZIP to a static file upload service that accepts archives, or publish its extracted contents. For a Git build use Node.js 24, `npm run build` and the `dist` publish directory. Disable analytics, code injection, HTML rewriting and any fallback that serves the home page for missing files. Serve `.mjs` as JavaScript and `.wasm` as `application/wasm`. Check the deployed responses, even if the provider accepts the configuration.

## Caddy 2 on your own server

Use the **Caddy** archive. Extract it into a new directory. The archive includes a complete Caddyfile generated from the build's header policy. Only its `public/` directory belongs in the web root. Keep existing sites and their configuration separate.

On a dedicated server with Caddy installed, point the test hostname at the server and allow HTTP and HTTPS for automatic certificate management. Run the following from the extracted directory with an account that can bind ports 80 and 443. Replace the example hostname with your own.

```sh
export NUBO_HOST=pdf-test.example.org
export NUBO_ROOT="$PWD/public"
caddy validate --config Caddyfile --adapter caddyfile
caddy run --config Caddyfile --adapter caddyfile
```

For a service manager, set both variables in the service environment and give Caddy read access to the release directory. Keep its certificate storage persistent. The configuration rejects methods other than GET and HEAD, revalidates HTTP caches and serves the editor at `/editor.html` and `/editor`. It does not enable access logs. Review any upstream proxy and system logs independently.

## Check the actual host

Run this from the source checkout with the matching clean build. Use the exact HTTPS site root including the trailing slash. No personal document is needed.

```sh
npx playwright install chromium
node scripts/check-host.mjs https://pdf-test.example.org/
```

Inspect the response headers and cookie behavior in a fresh profile on the intended domain. Verify offline use after closing all tabs and reopening the editor. An origin change leaves local drafts and caches on the original origin. Export needed work there before a migration. Keep the previous release available for rollback. If checks fail, restore its entire directory and matching configuration, close all tabs, reconnect and recheck the previous version.

## Local HTTPS integration test

On Linux with Caddy 2, curl, unzip, certutil (libnss3-tools), Node.js and Playwright Chromium, run `bash scripts/check-caddy.sh` after packaging. This tests the extracted Caddy archive on loopback with a short-lived, isolated trust store. Public DNS, certificate issuance and a hosting provider's network remain outside this test.
