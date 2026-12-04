# Update check fixture

`test-manifest.json` is a signed test manifest for the read-only update check.
It points at a nonexistent test `RayrunBot-setup.exe`; the check must not
download it. It is not a release and must not be published as an update.

Raw URL:

```
https://raw.githubusercontent.com/RayrunOS/Rayrun-Bot/main/apps/rayrun-bot-desktop/update/fixtures/test-manifest.json
```

The pinned public key is [`../public-key.pem`](../public-key.pem). The matching
private key is kept outside the repository and used as the
`UPDATE_SIGNING_KEY` GitHub Actions secret.

Verified 2026-12-05 against the raw URL with `checkForUpdate` from version
`0.0.0`: `status=available`, version `0.0.1`, size 18, signature valid.
