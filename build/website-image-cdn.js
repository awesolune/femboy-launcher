'use strict';
const images = require('./website-image-cdn.json');

const imageOrigin = 'https://storage.yandexcloud.net/qboost-femboy-public-images/';
const imageSource = /(?<=["'`(,\s=])(?:https:\/\/femboylauncher\.ru)?\/(?<path>(?:[\w.%@-]+\/)*[\w.%@-]+\.(?:png|webp|avif|jpe?g|gif|svg|ico))(?=[?"'`\s,)<#])/gi;
const containsReferences = /\.(?:html|css|js|webmanifest)$/i;
const siteOrigin = 'https://femboylauncher.ru';

function rewriteManifestIcons(original, fileName, imageUrls) {
  const manifestUrl = new URL(fileName, siteOrigin);
  return original.replace(/("src"\s*:\s*")([^"\\]+)(")/g, (originalSrc, start, src, end) => {
    const url = new URL(src, manifestUrl);
    const image = url.origin === siteOrigin && imageUrls.get(url.pathname.slice(1));
    return image ? start + image + url.search + url.hash + end : originalSrc;
  });
}

function useWebsiteImageCdn(files, digest, manifest = images) {
  const imageUrls = new Map();
  for (const file of files) {
    const image = Object.hasOwn(manifest, file.name) && manifest[file.name];
    if (image && image.sha256 === file.sha256) {
      imageUrls.set(file.name, imageOrigin + image.key);
    }
  }
  for (const file of files) {
    if (!containsReferences.test(file.name)) continue;
    const original = file.body.toString('utf8');
    const updated = file.name.endsWith('.webmanifest')
      ? rewriteManifestIcons(original, file.name, imageUrls)
      : original.replace(imageSource, (reference, name) => imageUrls.get(name) || reference);
    if (updated === original) continue;
    file.body = Buffer.from(updated);
    file.sha256 = digest(file.body);
  }
}

module.exports = { useWebsiteImageCdn };
