/**
 * EFSS Markdown preview subset.
 * Rendering is escape-first; Markdown source is never rewritten by this module.
 * Intentionally no HTML passthrough, image loading, scripting or dependencies.
 */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;",
  })[char]);
}

export function renderInline(source) {
  const protectedFragments = [];
  // The source may contain literal private-use codepoints. Choose a token
  // delimiter absent from it so authored text cannot impersonate placeholders.
  const input = String(source);
  const runs = input.match(/\uE000+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  const sentinel = "\uE000".repeat(longest + 1);
  const tokenPattern = new RegExp(sentinel + "(\\d+)" + sentinel, "g");
  const protect = (html) => {
    const index = protectedFragments.push(html) - 1;
    return sentinel + index + sentinel;
  };
  let text = escapeHtml(input);

  // Protected tokens prevent formatting inside links and code spans.
  text = text.replace(/(?<!\x60)(\x60+)(?!\x60)([^\n]*?)(?<!\x60)\1(?!\x60)/g, (_, marks, code) => {
    // Only equal-length delimiter runs close a code span.
    const normalized = /^ .* $/.test(code) && /[^ ]/.test(code) ? code.slice(1, -1) : code;
    return protect("<code>" + normalized + "</code>");
  });
  // Render HTTP(S) angle-bracket autolinks without enabling raw HTML.
  text = text.replace(/&lt;(https?:\/\/[^\s<>]+?)&gt;/gi, (match, url) =>
    url.includes(sentinel) || /&(?:lt|gt|quot|#39);/i.test(url)
      ? match
      : protect('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + "</a>")
  );
  text = text.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s()<>"']+)\)/gi,
    (match, label, url) =>
      /^https?:\/\//i.test(url)
        && !url.includes(sentinel)
        && !Array.from(label.matchAll(tokenPattern)).some((token) => protectedFragments[Number(token[1])]?.startsWith("<a "))
        ? protect('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + label.replace(tokenPattern, (token, index) => protectedFragments[Number(index)] ?? token) + "</a>")
        : match
  );

  text = text.replace(/\*\*\*([^*\n]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^\p{L}\p{N}_])__([^_\n]+)__(?![\p{L}\p{N}_])/gu, "$1<strong>$2</strong>");
  text = text.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^\p{L}\p{N}_])_([^_\n]+)_(?![\p{L}\p{N}_])/gu, "$1<em>$2</em>");

  return text.replace(tokenPattern, (match, index) =>
    protectedFragments[Number(index)] ?? match
  );
}

const CALLOUTS = new Set(["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]);
const FENCE = /^ {0,3}(\x60{3,}(?!\x60)(?=[^\x60]*$)|~{3,})(.*)$/;
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)$/;
const RULE = /^[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const BULLET = /^ {0,3}[-*+][ \t]+(.*)$/;
const NUMBERED = /^ {0,3}\d{1,9}[.)][ \t]+(.*)$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;

function startsBlock(line) {
  return Boolean(
    FENCE.test(line) || HEADING.test(line) || RULE.test(line)
    || BULLET.test(line) || NUMBERED.test(line) || QUOTE.test(line)
  );
}

function renderList(lines, start, ordered) {
  const parts = [];
  const pattern = ordered ? NUMBERED : BULLET;
  let i = start;
  while (i < lines.length) {
    const match = lines[i].match(pattern);
    if (!match || RULE.test(lines[i])) break;
    const task = match[1].match(/^\[([ xX])\](?:\s+(.*))?$/);
    if (task) {
      const done = task[1].toLowerCase() === "x";
      parts.push('<li class="efss-task"><span aria-label="' +
        (done ? "Completed" : "Not completed") + '">' +
        (done ? "☑" : "☐") + "</span> " + renderInline(task[2] ?? "") + "</li>");
    } else {
      parts.push("<li>" + renderInline(match[1]) + "</li>");
    }
    i++;
  }
  const tag = ordered ? "ol" : "ul";
  const startNumber = ordered ? Number(lines[start].match(/^\s{0,3}(\d+)/)?.[1]) : 1;
  const startAttribute = ordered && Number.isSafeInteger(startNumber) && startNumber >= 0 && startNumber <= 2147483647 && startNumber !== 1
    ? ' start="' + startNumber + '"' : "";
  return { html: "<" + tag + startAttribute + ">" + parts.join("") + "</" + tag + ">", end: i };
}

/**
 * Render a restricted Markdown subset into safe HTML.
 * Maximum preview length is capped; the persisted source is NOT capped.
 */
export function renderMarkdown(source, maxChars = 120000) {
  const original = String(source ?? "");
  const requestedCap = Number(maxChars);
  const cap = Number.isFinite(requestedCap)
    ? Math.max(0, Math.min(Math.trunc(requestedCap), 500000))
    : 120000;
  const truncated = original.length > cap;
  // Do not cut a UTF-16 surrogate pair at the preview boundary.
  let end = Math.min(original.length, cap);
  if (end > 0 && end < original.length && /[\uD800-\uDBFF]/.test(original[end - 1]) &&
      /[\uDC00-\uDFFF]/.test(original[end])) end--;
  const text = original.slice(0, end).replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const result = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const fence = line.match(FENCE);
    if (fence) {
      const mark = fence[1][0];
      const count = fence[1].length;
      const code = [];
      const indent = line.match(/^ */)[0].length;
      i++;
      const close = new RegExp("^ {0,3}" + (mark === "\x60" ? "\\x60" : "~") +
        "{" + count + ",}\\s*$");
      while (i < lines.length && !close.test(lines[i])) {
        code.push(lines[i++].replace(new RegExp("^ {0," + indent + "}"), ""));
      }
      if (i < lines.length) i++;
      const language = fence[2].trim().split(/\s+/)[0];
      const languageClass = /^[a-zA-Z0-9_+-]{1,40}$/.test(language) ? ' class="language-' + language + '"' : "";
      result.push("<pre><code" + languageClass + ">" + escapeHtml(code.join("\n")) + "</code></pre>");
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      const level = heading[1].length;
      result.push("<h" + level + ">" + renderInline((heading[2] ?? "").replace(/(?:^|[ \t]+)#+[ \t]*$/, "")) + "</h" + level + ">");
      i++;
      continue;
    }
    if (RULE.test(line)) { result.push("<hr>"); i++; continue; }

    // Four-space or tab-indented code is literal, not inline Markdown.
    if (/^(?: {4}|\t)/.test(line)) {
      const code = [];
      while (i < lines.length) {
        if (/^(?: {4}|\t)/.test(lines[i])) code.push(lines[i++].replace(/^(?: {4}|\t)/, ""));
        else if (!lines[i].trim() && /^(?: {4}|\t)/.test(lines[i + 1] ?? "")) { code.push(""); i++; }
        else break;
      }
      result.push("<pre><code>" + escapeHtml(code.join("\n")) + "</code></pre>");
      continue;
    }

    const underline = lines[i + 1]?.match(/^ {0,3}(=+|-+)[ \t]*$/);
    if (underline && !startsBlock(line) && !/^ {4}|^\t/.test(line)) {
      const level = underline[1][0] === "=" ? 1 : 2;
      result.push("<h" + level + ">" + renderInline(line.trim()) + "</h" + level + ">");
      i += 2;
      continue;
    }

    const quote = line.match(QUOTE);
    if (quote) {
      const calloutMatch = quote[1].match(/^\[!([A-Za-z]+)\]\s*(.*)$/);
      const kind = calloutMatch?.[1]?.toUpperCase();
      if (kind && CALLOUTS.has(kind)) {
        const body = [];
        if (calloutMatch[2]) body.push(calloutMatch[2]);
        i++;
        while (i < lines.length && QUOTE.test(lines[i])) {
          body.push(lines[i].match(QUOTE)[1]); i++;
        }
        const slug = kind.toLowerCase();
        result.push('<aside class="efss-callout efss-callout-' + slug +
          '" role="note"><strong>' + kind + "</strong><p>" +
          body.map(renderInline).join("<br>") + "</p></aside>");
      } else {
        const body = [];
        while (i < lines.length && QUOTE.test(lines[i])) {
          body.push(lines[i].match(QUOTE)[1]); i++;
        }
        result.push("<blockquote>" + body.map(renderInline).join("<br>") + "</blockquote>");
      }
      continue;
    }

    if (BULLET.test(line) || NUMBERED.test(line)) {
      const ordered = NUMBERED.test(line);
      const list = renderList(lines, i, ordered);
      result.push(list.html);
      i = list.end;
      continue;
    }

    const paragraph = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      paragraph.push(lines[i++]);
    }
    result.push("<p>" + paragraph.map(renderInline).join("<br>") + "</p>");
  }

  if (truncated) {
    result.push('<p class="efss-preview-warning">Preview shortened for performance; complete source is preserved.</p>');
  }
  return result.join("\n") || '<p class="efss-empty">Nothing to preview yet.</p>';
}
