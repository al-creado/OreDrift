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

The workflow refuses a keystore whose SHA1 does not start `18:13:0D:74` (the key Google expects for this app).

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

## Dry run (builds and signs, uploads nothing)

**Actions, Release to closed testing, Run workflow**, type a version, leave **Upload** unticked. Use it to check the
secrets before the first real release. Ticking Upload sends it to Play like a tag would.

## If something fails
- "The secret X is not set": add it as above.
- "not the upload key Google expects": the keystore is not the original; use the one with the `18:13:0D:74` fingerprint.
- A Play error about permissions: the service account has not been invited with release permission in Play Console, or
  the Android Publisher API is not enabled for its project.
- "version code has already been used": a rare clash with an earlier manual upload; push another tag (the run number
  moves on).

To revoke access, delete the service account key in Google Cloud and remove the secrets in GitHub.
