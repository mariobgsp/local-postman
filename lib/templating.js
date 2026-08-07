function resolveTemplate(text, vars) {
  if (typeof text !== 'string') return text;
  vars = vars || {};
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) =>
    key in vars ? String(vars[key]) : match
  );
}

function buildUrlWithParams(url, params, vars) {
  const enabled = (params || []).filter(
    (p) => p && p.enabled !== false && String(p.key || '').trim() !== ''
  );
  if (!enabled.length) return url;
  const urlObj = new URL(url);
  for (const p of enabled) {
    const key = resolveTemplate(p.key, vars);
    const value = resolveTemplate(String(p.value || ''), vars);
    urlObj.searchParams.append(key, value);
  }
  return urlObj.toString();
}

module.exports = { resolveTemplate, buildUrlWithParams };