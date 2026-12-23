import { brandText } from '../utils';

/**
 * Cleanly parses real AI agent markdown output into structured sections,
 * bullet recommendations, key-value insights, keywords, and hashtags.
 * Never fabricates data: only extracts what exists in the markdown string.
 */
export function parseAgentMarkdown(rawText = '') {
  const text = brandText(String(rawText || '')).trim();
  if (!text) {
    return { text: '', sections: [], hashtags: [], bullets: [], kv: [] };
  }

  const lines = text.split(/\r?\n/);
  const sections = [];
  let current = { title: 'Executive Summary', level: 2, lines: [], bullets: [], kv: [] };

  const pushCurrent = () => {
    const cleanLines = current.lines.filter((l) => l.trim() !== '');
    if (cleanLines.length || current.bullets.length || current.kv.length) {
      sections.push({
        title: current.title,
        level: current.level,
        body: cleanLines.join('\n').trim(),
        bullets: current.bullets,
        kv: current.kv,
      });
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    const boldHeading = !hMatch && line.match(/^\*\*([^*]{3,70}):?\*\*:?$/);

    if (hMatch || boldHeading) {
      pushCurrent();
      const title = (hMatch ? hMatch[2] : boldHeading[1]).replace(/\*\*/g, '').replace(/:$/, '').trim();
      current = { title, level: hMatch ? hMatch[1].length : 2, lines: [], bullets: [], kv: [] };
      continue;
    }

    const bMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.+)$/);
    if (bMatch) {
      const item = bMatch[1].replace(/\*\*/g, '').trim();
      current.bullets.push(item);
      const kvB = item.match(/^([^:]{2,40}):\s+(.+)$/);
      if (kvB) current.kv.push({ key: kvB[1].trim(), value: kvB[2].trim() });
    } else if (line) {
      const kvL = line.replace(/\*\*/g, '').match(/^([^:]{2,40}):\s+(.+)$/);
      if (kvL && !line.startsWith('http')) {
        current.kv.push({ key: kvL[1].trim(), value: kvL[2].trim() });
      }
      current.lines.push(rawLine);
    }
  }
  pushCurrent();

  const hashtags = Array.from(
    new Set((text.match(/#[A-Za-z0-9_]+/g) || []).map((t) => t.trim()))
  );

  const allBullets = sections.flatMap((s) => s.bullets);
  const allKv = sections.flatMap((s) => s.kv);

  return { text, sections, hashtags, bullets: allBullets, kv: allKv };
}

export function findSections(parsed, patterns = []) {
  if (!parsed?.sections?.length) return [];
  const res = patterns.map((p) => (p instanceof RegExp ? p : new RegExp(p, 'i')));
  return parsed.sections.filter((s) => res.some((re) => re.test(s.title)));
}

export function collectTokens(parsed, headingPatterns = []) {
  const matched = findSections(parsed, headingPatterns);
  const out = [];
  const seen = new Set();
  const add = (val) => {
    const clean = val.replace(/^["'`#]+|["'`.,;]+$/g, '').trim();
    if (clean.length >= 2 && clean.length <= 42 && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
    }
  };

  for (const s of matched) {
    for (const b of s.bullets) {
      if (b.includes(',') && b.length < 180) b.split(',').forEach(add);
      else if (b.length <= 45) add(b);
    }
    if (!s.bullets.length && s.body) {
      s.body
        .split(/[\n,;•|]+/)
        .filter((x) => x.trim().length <= 40)
        .forEach(add);
    }
  }
  return out;
}
