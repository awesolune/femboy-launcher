'use strict';
// Exact observed Cloudflare insertions; only their request-specific values vary.
const templates = [
  "<script>(function(){function c(){var b=a.contentDocument||(a.contentWindow&&a.contentWindow.document);if(b){var d=b.createElement('script');d.innerHTML=\"window.__CF$cv$params={r:'RAYID',t:'TIMESTAMP'};var l=window.parent.location,o;try{o=new URL(l.origin).origin}catch(e){try{o=new URL(new URL(l.href).origin).origin}catch(e){o=''}}var u='/cdn-cgi/challenge-platform/scripts/jsd/main.js?ray=RAYID',a=document.createElement('script');a.src=o?new URL(u,o).href:u;document.getElementsByTagName('head')[0].appendChild(a);\";b.getElementsByTagName('head')[0].appendChild(d)}}if(document.body){var a=document.createElement('iframe');a.height=1;a.width=1;a.style.position='absolute';a.style.top=0;a.style.left=0;a.style.border='none';a.style.visibility='hidden';document.body.appendChild(a);if('loading'!==document.readyState)c();else if(window.addEventListener)document.addEventListener('DOMContentLoaded',c);else{var e=document.onreadystatechange||function(){};document.onreadystatechange=function(b){e(b);'loading'!==document.readyState&&(document.onreadystatechange=e,c())}}}})();</script>",
  "<script type=\"module\" src=\"https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092\" integrity=\"sha512-UKNk8GbxkABxKcXYuLkO16EleLGUkcvJWtpSNmExE0Too3ZaFAxTscNWEc1OdAv5/BikHawapSCaiD2XCmp+Bw==\" data-cf-beacon='{\"version\":\"2024.11.0\",\"token\":\"TOKEN\",\"r\":1,\"spa\":2}' crossorigin=\"anonymous\"></script>"
];
function matcher(template) {
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('RAYID', '[a-f0-9]{16}')
    .replaceAll('TIMESTAMP', '[A-Za-z0-9+/=]+')
    .replaceAll('TOKEN', '[a-f0-9]+');
  return new RegExp('^' + escaped);
}
const patterns = templates.map(matcher);
function publicHtmlMatches(actual, expected) {
  if (actual === expected) return true;
  const pos = expected.lastIndexOf('</body>');
  if (pos < 0 || !actual.startsWith(expected.slice(0, pos)) || !actual.endsWith(expected.slice(pos))) return false;
  let inserted = actual.slice(pos, actual.length - (expected.length - pos));
  let used = 0;
  while (inserted) {
    if (inserted.startsWith('\n')) inserted = inserted.slice(1);
    if (!inserted) break;
    let found = false;
    for (let n = 0; n < patterns.length; n++) {
      if (used & (1 << n)) continue;
      const match = patterns[n].exec(inserted);
      if (match) { inserted = inserted.slice(match[0].length); used |= 1 << n; found = true; break; }
    }
    if (!found) return false;
  }
  return used !== 0;
}
module.exports = { publicHtmlMatches, templates };
