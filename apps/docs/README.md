# Elicit.js docs

The source of the documentation site, live at <https://elicitjs.github.io/>. It sits in the
ElicitJS monorepo beside the library it documents and imports it through the `@elicit` alias.

A push to `main` that touches this app or the library builds the site and publishes it. See
[CONTRIBUTING.md](../../CONTRIBUTING.md#publishing-the-documentation). `/DEPLOY.json` on the
live site names the commit it was built from.

## Working on it

From the repo root:

```bash
npm install
npm run dev                                       # dev server
npm run build:site && npx serve apps/docs/out     # preview exactly what ships
```
