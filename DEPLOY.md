# Deploying Varied Summons

The repo is committed locally but has no remote yet, because this machine has no
GitHub credentials configured. Two steps: push the code, then host the built
extension so Owlbear can load it.

## 1. Push to GitHub

Create an empty repo at https://github.com/new named `owlbear-varied-summons`
(do **not** initialise it with a README, the commit already exists).

Then, from this folder:

```
git remote add origin https://github.com/<your-username>/owlbear-varied-summons.git
git branch -M main
git push -u origin main
```

If you have the GitHub CLI instead:

```
gh repo create owlbear-varied-summons --public --source=. --push
```

## 2. Host the extension

Owlbear loads the extension from a URL, not from GitHub directly. The `dist/`
folder is the deployable artifact.

### Cloudflare Pages (what the original uses, free)

```
npm run build
npx wrangler pages deploy dist --project-name varied-summons
```

Wrangler prints something like `https://abc123.varied-summons.pages.dev`.

### GitHub Pages (free, but needs a branch)

```
npm run build
git subtree push --prefix dist origin gh-pages
```

Then in repo Settings → Pages, set the source to the `gh-pages` branch.

## 3. Add it to Owlbear

Copy the manifest URL — it is your deployment URL plus `/manifest.json`:

```
https://<your-deployment>/manifest.json
```

In Owlbear Rodeo: **Settings → Extensions → Add Custom Extension**, paste that
link. You must be the GM. Existing rooms need the extension enabled too
(**Room settings → Extensions**).

## Verifying a deployment

The manifest and all assets must be reachable over HTTPS:

```
curl -s https://<your-deployment>/manifest.json
curl -s -o /dev/null -w "%{http_code}\n" https://<your-deployment>/token-variants.json
```

Both should return 200. `token-variants.json` is ~122 KB (19 KB gzipped), so
enable compression on the host — Cloudflare and GitHub Pages both do by default.
