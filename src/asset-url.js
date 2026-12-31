// Resolves a bundled asset to a URL that works wherever the extension is hosted.
//
// Owlbear extensions get deployed either at a domain root (Cloudflare Pages,
// https://example.pages.dev) or under a subpath (GitHub Pages project sites,
// https://user.github.io/repo). Absolute paths like '/dice.svg' only work at a
// root; under a subpath they 404, which silently prevents the tool from
// registering at all.
//
// Resolving against document.baseURI handles both cases.
export function assetUrl(file) {
  const clean = file.replace(/^\//, '');
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL(clean, document.baseURI).href;
  }
  return `/${clean}`;
}
