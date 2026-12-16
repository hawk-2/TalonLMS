export const DEFAULT_DOMAINS = ['youtube.com', 'tiktok.com', 'instagram.com', 'reddit.com', 'x.com', 'twitter.com', 'facebook.com', 'netflix.com', 'twitch.tv'];

export function normalizeDomain(value) {
  const domain = value.trim().toLowerCase().replace(/\.$/, '');
  if (domain.length > 253 || !domain.includes('.') || !domain.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
    throw new Error(`Invalid domain: ${value}`);
  }
  return domain;
}
export function parseDomains(text) {
  return [...new Set(text.split(/[\n,]+/).map(x => x.trim()).filter(Boolean).map(normalizeDomain))];
}
export function matchesDomain(hostname, domain) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const suffix = normalizeDomain(domain);
  return host === suffix || host.endsWith(`.${suffix}`);
}
export function domainPermissions(domains) {
  return domains.flatMap(domain => [`http://*.${domain}/*`, `https://*.${domain}/*`]);
}
export function buildRules(domains, redirectUrl) {
  return [...new Set(domains.map(normalizeDomain))].map((domain, index) => ({
    id: index + 1, priority: 1,
    action: { type: 'redirect', redirect: { url: redirectUrl } },
    condition: { requestDomains: [domain], resourceTypes: ['main_frame'] }
  }));
}
