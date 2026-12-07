'use strict';

/** Removes HTML tags and control characters from free text. */
function plainText(value) {
  let text = String(value);
  let previous;
  do {
    previous = text;
    text = text
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<[a-z!/?][^<>]*>?/gi, '');
  } while (text !== previous);
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
}

module.exports = { plainText };
