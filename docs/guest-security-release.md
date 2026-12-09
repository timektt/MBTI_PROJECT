# Guest Security Release

Scope: guest-local only. Do not provision credentials or enable cloud persistence,
account services, or AI as part of this release.

## Request Controls

- Vercel WAF: one per-IP fixed-window rule for `/api/`, 60 requests in 60
  seconds. Do not apply it to page or static asset requests. The rule lives in the
  Vercel project, independent of deployment versions.
- PNG export: 12 requests per IP and route in 60 seconds per server instance,
  JSON bodies up to 16 KiB, and allowlisted PNG assets bundled with the function.
  Rendering makes no outbound asset requests and forwards no credentials.
  The in-process rate limiter is not a distributed quota.
- Inactive account and database endpoints fail closed before touching a provider,
  even when the environment says `cloud` but the runtime manifest is not ready.

## Release Checks

1. Run `npm audit --omit=dev`, `npm run verify`, and the guest preflight for both
   Preview and Production. Generate the local fixtures with
   `npm run ui:fixtures:generate` before the current-source browser sweep.
2. Smoke-test the staged deployment: home, quiz, and type detail load; a synthetic
   result produces a valid PNG; a non-JSON body is rejected; the database health
   endpoint returns `503 account_runtime_held`; the AI endpoint stays absent.
3. Verify the published WAF settings and a bounded test on Preview: the held
   health route returns `429` when the window is exhausted, while a user page
   still loads. Do not send a burst to the public domain for release smoke tests.
4. Record the currently aliased Production deployment ID before promotion. After
   promotion, verify the public alias and repeat the normal-traffic smoke tests.

## Production Evidence

- 2026-12-09: the initial patched Production release on
  `mbti-project-opal.vercel.app` was `dpl_GE7CgD6aZGVk36paTnQ5f8EvW7Y1`, deployed
  via CLI from an isolated checkout based on `0a3b8de`. This is the verified
  rollback candidate for the Git-backed release of the same patch.
- WAF rule `rule_mbti_guest_api_burst_limit_2PJlNk` is active. A 61-request
  Preview check returned 60 held `503` responses and then `429`; Home stayed `200`.
- The public domain passed Home, Quiz, Types, and synthetic PNG smoke tests.
  PNG returns `200 image/png` at 1080 by 1350; wrong media type returns `415`;
  a body larger than 16 KiB returns `413`. Account and DB stay held, and AI
  returns `404`. No live AI calls were made.
- Production URL settings now use the public canonical origin. Runtime audit
  reports zero findings; the full npm audit still reports development-tool findings.

## Rollback

Reassign the verified CLI deployment only if necessary to restore availability.
Leave the WAF active. Do not roll back to the original vulnerable baseline
`dpl_FH9YsXGeBGQJKWFFm6aEM6k7tSA5` or the intermediate hardening builds on which
anonymous PNG export failed.
For a WAF false positive, adjust the rule threshold or scope separately, verify
the published rule, and retry the affected workflow.
