'use client';

/**
 * Presentation-only tokenisers for the code samples on the landing page and
 * the open-data docs. Deliberately tiny and deterministic - the same input
 * always produces the same nodes, so the server and client renders match and
 * there is no hydration warning, and there is no syntax-highlighting
 * dependency to carry for what amounts to four colours.
 */

// Order matters: a key is a string immediately followed by a colon, so it has
// to be tried before the plain-string branch.
const JSON_TOKEN = /("(?:\\.|[^"\\])*")(\s*:)|("(?:\\.|[^"\\])*")|(\b-?\d+(?:\.\d+)?\b)|(\btrue\b|\bfalse\b|\bnull\b)/g;

export function highlightJson(source) {
    const nodes = [];
    let lastIndex = 0;
    let key = 0;

    for (const match of source.matchAll(JSON_TOKEN)) {
        const [raw, propName, colon, str, num, literal] = match;

        if (match.index > lastIndex) nodes.push(source.slice(lastIndex, match.index));

        if (propName) {
            nodes.push(<span key={key++} className="text-brand-300">{propName}</span>);
            nodes.push(colon);
        } else if (str) {
            nodes.push(<span key={key++} className="text-volt-300">{str}</span>);
        } else if (num || literal) {
            nodes.push(<span key={key++} className="text-sky-300">{num || literal}</span>);
        }

        lastIndex = match.index + raw.length;
    }

    if (lastIndex < source.length) nodes.push(source.slice(lastIndex));
    return nodes;
}

// Command name, then flags, then quoted strings and URLs.
const SHELL_TOKEN = /(^|\n)(\s*)(curl|node|python3?|http)\b|(\s-{1,2}[A-Za-z][\w-]*)|('[^']*'|"[^"]*")|(https?:\/\/\S+)/g;

export function highlightShell(source) {
    const nodes = [];
    let lastIndex = 0;
    let key = 0;

    for (const match of source.matchAll(SHELL_TOKEN)) {
        const [raw, lineStart, indent, command, flag, quoted, url] = match;

        if (match.index > lastIndex) nodes.push(source.slice(lastIndex, match.index));

        if (command) {
            nodes.push(lineStart);
            nodes.push(indent);
            nodes.push(<span key={key++} className="font-bold text-volt-300">{command}</span>);
        } else if (flag) {
            nodes.push(<span key={key++} className="text-brand-300">{flag}</span>);
        } else if (quoted) {
            nodes.push(<span key={key++} className="text-ink-300">{quoted}</span>);
        } else if (url) {
            nodes.push(<span key={key++} className="text-sky-300">{url}</span>);
        }

        lastIndex = match.index + raw.length;
    }

    if (lastIndex < source.length) nodes.push(source.slice(lastIndex));
    return nodes;
}

export function highlight(source, language) {
    if (language === 'json') return highlightJson(source);
    if (language === 'shell' || language === 'bash') return highlightShell(source);
    return source;
}
