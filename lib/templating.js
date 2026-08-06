function resolveTemplate(text, vars) {
  if (typeof text !== 'string') return text;
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key) =>
    key in vars ? String(vars[key]) : match
  );
}

function buildUrlWithParams(url, params) {
  const enabled = (params || []).filter(
    (p) => p && p.enabled !== false && String(p.key || '').trim() !== ''
  );
  if (!enabled.length) return url;
  const urlObj = new URL(url);
  for (const p of enabled) urlObj.searchParams.append(p.key, p.value);
  return urlObj.toString();
}

module.exports = { resolveTemplate, buildUrlWithParams };