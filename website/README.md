# Documentation website

The Docusaurus source lives here. GitHub Pages deployment is managed by
[feuer-rs/feuer-rs.github.io](https://github.com/feuer-rs/feuer-rs.github.io).

Use Node.js 24:

```sh
cd website
npm ci
npm start
```

Run `npm run build` to check the production build and internal links.

Pushes to `main` that change `website/`, `architecture.html`, or `queues.html`
trigger `.github/workflows/deploy-website.yml`, which dispatches the
**Deploy website** workflow in `feuer-rs/feuer-rs.github.io`. That workflow
checks out `feuer-rs/feuer` at `main`, builds this directory, and deploys to
https://feuer-rs.github.io/. You can also trigger deployment manually from
either repository's Actions tab.
