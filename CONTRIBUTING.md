# Contributing

Thanks for your interest in improving open-safeline.

## Development

- Node.js >= 22, no npm dependencies.
- Run `npm test` before opening a pull request.
- Keep the CLI interface, scope policy, and JSON output stable unless the change is explicitly about them.

## Pull requests

- Keep each pull request focused on one change.
- Describe what changed and how you verified it.
- Sign off every commit to certify the Developer Certificate of Origin 1.1
  (https://developercertificate.org/):

  ```sh
  git commit -s
  ```

  By signing off you confirm you have the right to submit the contribution
  under the project's MIT license.

## Do not submit

- Real credentials, cookies, tokens, JWT values, or captured request/response bodies.
- Test fixtures containing data from systems you are not authorized to share.
- Changes that remove the fail-closed scope policy or weaken default file permissions.

## Security issues

Do not open public issues for vulnerabilities. Follow [SECURITY.md](SECURITY.md).
