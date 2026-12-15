# Releasing Ore Drift to closed testing

Pushing a tag builds the signed bundle and sends it to the Google Play **closed-testing** track, published and sent for
review. The workflow is `.github/workflows/release.yml`. If Play refuses a published release (it can for an app that has
not had a full release yet), the bundle is saved as a **draft** on the same track and the run says so; roll it out in
Play Console.

## One-time setup (secrets never go in the repo or in chat)

In GitHub: your repository, **Settings, Secrets and variables, Actions**.

| Secret | What |
|---|---|
| `KEYSTORE_BASE64` | your original upload keystore as base64: `base64 -w0 upload-keystore.jks` (on a Mac: `base64 -i upload-keystore.jks`) |
| `KEYSTORE_PASSWORD` | the keystore password |
| `KEY_ALIAS` | the key alias (`upload` unless you chose another) |
| `KEY_PASSWORD` | the key password |
| `PLAY_SERVICE_ACCOUNT_JSON` | the whole JSON key file of a Google service account (below) |

Optional **variable** (same page, Variables tab): `PLAY_TRACK`, the closed-testing track name. It defaults to `alpha`.
If you made your own closed track, use its name from Play Console.

The workflow refuses a keystore whose SHA1 does not start with the upload key Google expects for this app: `18:13:0D:74`
by default, or whatever you set in the optional variable `UPLOAD_KEY_SHA1_PREFIX` after replacing the key (below).

**The Google service account**
1. In Google Cloud Console create a project (or use one), enable the **Google Play Android Developer API**, create a
   **service account**, and download a **JSON key** for it.
2. In Play Console, **Users and permissions**, invite the service account's email and give it permission to release to
   testing tracks (and to manage testing track releases) for this app.
3. Paste the JSON file's contents into the `PLAY_SERVICE_ACCOUNT_JSON` secret.

## Releasing

1. Update the release notes: `store/whatsnew/whatsnew-en-US` (at most 500 characters). **Its first line must mention the
   new version**, for example `What's new in 0.6.1`. The workflow stops if it does not, so old notes cannot go out.
2. Merge to `main`, then tag it and push the tag:
   ```
   git tag v0.6.1 && git push origin v0.6.1
   ```
3. Watch the run under the repository's **Actions** tab. The signed bundle is also attached to a GitHub release and kept
   as a run artifact for 30 days.

The version name comes from the tag. The version code is 100 plus the run number, so it always goes up (and never
collides with the older codes 1 to 9). `android/app/build.gradle` keeps its own numbers for local builds.

## Replacing the upload key

Google keeps the key your players' installs depend on (Play app signing), so only the *upload* key changes.
1. Create the new keystore on your own computer and back it up somewhere safe (a lost key means doing this again):
   `keytool -genkeypair -v -keystore upload-keystore-new.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. Export its certificate: `keytool -export -rfc -keystore upload-keystore-new.jks -alias upload -file upload_certificate.pem`
3. Play Console, **Protected with Play, Play Store protection, Manage Play app signing**, then in the *Upload key
   certificate* section click **Request upload key reset** (older layouts: Release, Setup, App integrity, the *App signing*
   tab). Give a reason and upload the `.pem` file. If the button is greyed out, the account owner or an admin has to
   request it. Google emails you when it is approved (usually a few days) and says from when the new key works.
   Do not upload with the new key before then.
4. Get the new fingerprint: `keytool -list -v -keystore upload-keystore-new.jks -alias upload` and copy the **SHA1** line.
   In GitHub, **Settings, Secrets and variables, Actions, Variables**, set `UPLOAD_KEY_SHA1_PREFIX` to its first four bytes
   (for example `AB:CD:EF:01`). A fingerprint is public, so it is fine to share.
5. Update the secrets `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD` to the new keystore.
6. Run the dry run (below) before the next real release.

## Dry run (builds and signs, uploads nothing)

**Actions, Release to closed testing, Run workflow**, type a version, leave **Upload** unticked. Use it to check the
secrets before the first real release. Ticking Upload sends it to Play like a tag would.

## If something fails
- "The secret X is not set": add it as above.
- "not the upload key Google expects": the keystore does not match the expected fingerprint. Use the registered upload key, or set `UPLOAD_KEY_SHA1_PREFIX` to the new key's prefix once Google has approved it.
- A Play error about permissions: the service account has not been invited with release permission in Play Console, or
  the Android Publisher API is not enabled for its project.
- "version code has already been used": a rare clash with an earlier manual upload; push another tag (the run number
  moves on).

To revoke access, delete the service account key in Google Cloud and remove the secrets in GitHub.
