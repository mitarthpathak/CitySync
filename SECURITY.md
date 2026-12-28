# Security policy

Fixes go to `master`, which is what [city-sync-alpha.vercel.app](https://city-sync-alpha.vercel.app) runs. Older releases are not patched.

## Reporting a vulnerability

Please do not open a public issue. Use **[Report a vulnerability](https://github.com/mitarthpathak/CitySync/security/advisories/new)**.
If that page is not available, send a private message to
[Mitarth Pathak on LinkedIn](https://www.linkedin.com/in/mitarth-pathak/).

Tell us what is affected, how to reproduce it, and what an attacker could do with it. We are a small
team, so allow a few days for a reply.

**A wrong or misplaced alert** is not a security problem: [report it as a bug](https://github.com/mitarthpathak/CitySync/issues/new?template=bug_report.yml).

## What matters most here

- Exposure of a server key through an API answer, a log or the web app.
- Script injection through text from an outside feed, such as a headline or an alert.
- A request that makes the server call an address of the visitor's choice.
- A way around the rate limit, or one request that makes the server call many outside services.

## Known limits

- There are no accounts, and the API is public and read-only.
- Rate limits are counted in memory by each server instance.
- Outside feeds can be wrong or late. CitySync is not an official warning service.
