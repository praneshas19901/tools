# Project Tracker V2 setup and security notes

`project-tracker-v2.html` is the Project Tracker app. It uses Neon Auth for sign-in and stores encrypted workspaces in `public.project_workspaces_e2ee`, created by [`db/project-workspaces-e2ee-v2.sql`](../db/project-workspaces-e2ee-v2.sql). The app runs as a static site and uses Neon’s authenticated Data API; it does not require a custom server or database credential in the browser.

## Setup

1. In Neon Console, enable Managed Neon Auth and the Data API for the target project branch, then copy the Auth URL and Data API URL. The Auth URL commonly ends in `/dbname/auth`; the Data API URL commonly ends in `/dbname/rest/v1`.
2. Add the GitHub Pages site origin to Neon Auth’s trusted domains, such as `https://praneshas19901.github.io`. Use the origin only; do not include the repository path. Configure email/password sign-up and verification as needed. Managed Neon Auth requires an AWS-region project and cannot be enabled with IP Allow or Private Networking active.
3. Run [`db/project-workspaces-e2ee-v2.sql`](../db/project-workspaces-e2ee-v2.sql) in the same branch and database. It creates the encrypted workspace table, enables forced row-level security, and scopes access to the authenticated Neon user.
4. Add these repository secrets under **Settings → Secrets and variables → Actions**:

   | Secret | Value |
   | --- | --- |
   | `NEON_AUTH_URL` | The Auth URL from Neon Console. |
   | `NEON_DATA_API_URL` | The Data API URL from Neon Console. |

   These are public endpoint URLs, not credentials. The GitHub Actions deployment workflow injects them into `project-tracker-v2.html`. Run **Actions → Deploy to GitHub Pages → Run workflow**, or push a change to `main`, to publish the app over HTTPS.
5. Sign in with the account password, then create a separate encryption passphrase of at least 14 characters with at least one punctuation mark or symbol. On another device, sign in and unlock with that encryption passphrase.

The Argon2id implementation is the pinned `hash-wasm@4.10.0` browser package, loaded from esm.sh. Parameters are recorded with the key vault and bounded by the browser before use: 64 MiB memory, 3 iterations, one lane, 32-byte output, and a fresh 16-byte salt. AES-256-GCM uses a random 32-byte DEK, fresh 12-byte nonce for each workspace encryption and key wrap, and a 128-bit tag. AAD binds the encrypted workspace to the Neon user ID, opaque workspace record ID, `projects` collection and schema/format version; the wrapping AAD binds the wrapped DEK to its account and purpose. Envelopes and key-vault metadata are versioned.

The whole workspace is encrypted as one record. This keeps project names, descriptions, budgets, dates, milestones, tasks and notes out of Neon columns. Neon can still see account IDs, ciphertext size, update timestamps and access patterns. The current implementation uses optimistic workspace-version updates; a stale update returns a conflict instead of silently overwriting a newer workspace.

## Local handling and limits

The V2 IndexedDB cache stores only the encrypted workspace envelope and wrapped DEK metadata. Edits require an authenticated, unlocked cloud workspace and are not queued for offline upload. JSON import and export use the browser File System Access API and are available only while signed in and unlocked. Import reads the selected plaintext JSON locally, replaces the in-memory workspace, then encrypts it before cloud upload. Export explicitly warns and writes the decrypted workspace as plaintext JSON to the user-selected local file. Exported JSON is outside the E2EE protection; anyone with access to that file can read it. This V2 does not link or automatically synchronize a file.

Passphrase recovery, passphrase changes, and cross-device recovery are not implemented. Losing the encryption passphrase makes the workspace unrecoverable. Existing workspace data is not automatically migrated. Retain any data you need before moving to V2; JSON import encrypts data in the browser before cloud upload.

The full demo warning appears on first load; Hide moves it to a compact bottom-corner notice, and that layout preference is stored in local storage. The app locks after 15 minutes without pointer or keyboard activity and on sign-out. Locking clears application state and the in-memory `CryptoKey` reference, but JavaScript cannot guarantee memory zeroization. A Neon administrator or database dump should see ciphertext and wrapped key material but does not possess the keys required to decrypt it under this design. This does not protect against malicious JavaScript served by the site publisher, XSS, hostile extensions, compromised devices, keyloggers, or malware. A publisher controlling the delivered JavaScript could capture the passphrase or plaintext. HTTPS is required in production.

This is an incremental client integration, not a production security certification. No automated cryptographic, authorization, multi-browser, dependency, or deployment security tests were added or run here. Before relying on it for sensitive data, review the implementation and the Data API/RLS configuration, test conflict and authorization behavior, and establish a recovery plan that does not give an administrator decryption capability.
