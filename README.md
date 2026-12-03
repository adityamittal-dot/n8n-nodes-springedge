# n8n-nodes-springedge

n8n community nodes for [Spring Edge](https://www.springedge.com) SMS (India, DLT).

- **Spring Edge** node: send SMS, check delivery status, balance, sender headers and DLT templates.
- **Spring Edge Delivery Trigger** node: receives Spring Edge delivery reports (callback URL).

**Setup guide:** [Spring Edge SMS for n8n](https://docs.google.com/document/d/1-3HJjWS72wS5kAU6zHuw6_sGkE6IkrxyvoI6n97vfg0/view) (step by step, with DLT rules and troubleshooting).

## Install

Self-hosted n8n: **Settings > Community Nodes > Install**, enter `n8n-nodes-springedge`, accept the risk prompt and install.

n8n Cloud: community nodes appear on Cloud only after n8n verifies the package. Until then, use the
HTTP Request workflows in `workflows/` (they use built-in nodes only).

## Credentials

Create a **Spring Edge API** credential and paste the API key from the Spring Edge panel.
The credential test calls `status/credit`. Spring Edge answers "Invalid Credentials or Inactive
Account" both for a wrong key and for a zero balance.

## Operations

| Resource | Operation | Endpoint |
| --- | --- | --- |
| SMS | Send (sender from your approved headers, to, message; options Unicode, Promotional, Label, Callback URL) | `web/send` |
| SMS | Get Status (by message ID or mobile number) | `status/message` |
| SMS | Get Group Status (by group ID from Send) | `status/group` |
| Account | Get Balance | `status/credit` |
| Sender | List Headers | `web/get_headers` |
| Template | List (approved templates of a sender, with the number of `{#var#}` slots) | `web/get_templates` |
| Template | Fill (replaces each `{#var#}` in order with your values; no API call) | none |

### DLT notes

- The message must match an approved DLT template of the chosen sender exactly; only the `{#var#}`
  slots may change. Use Template > List to copy the approved text and Template > Fill to build it.
- There is no template ID parameter; Spring Edge matches the text.
- Promotional SMS can only be sent between 9 AM and 9 PM IST.

### Errors

Spring Edge returns most errors as HTTP 200 with an error text. The node turns them into n8n errors
with a hint, e.g. `Invalid Template Match` -> "The message text must match an approved DLT template
...". HTTP 429 shows the Retry-After value. Turn on **Continue On Fail** to get errors as items.

## Delivery reports

Add a **Spring Edge Delivery Trigger**, activate the workflow and copy its Production URL. Pass it as
the **Callback URL** option of SMS > Send. Spring Edge calls it (GET) and the trigger outputs
`status`, `label`, `recipient` and `messageid`. Spring Edge has no webhook registration API, so the
URL is set per message.

## Development

```bash
npm install
npm run build   # n8n-node build
npm run lint    # n8n-node lint
npm test        # node --test, mocked HTTP
```

## License

MIT

## Releasing

1. Bump `version` in `package.json` and commit.
2. Tag and push: `git tag v0.1.0 && git push --tags`.
3. The **Publish to npm** GitHub Action lints, builds, tests and runs `npm run release` (the n8n CLI publishes with provenance). It needs either an `NPM_TOKEN` repository secret (npm granular access token with publish rights) or npm trusted publishing configured for this repo and the `publish.yml` workflow.
4. After the first release, submit the package for verification in the n8n Creator Portal so it appears on n8n Cloud.
