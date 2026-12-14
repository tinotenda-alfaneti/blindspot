#!/usr/bin/env node
/**
 * Verify candidate learning resources before they enter the catalogue. Runs only by hand.
 *
 *   node scripts/verify-resources.mjs            fetch each candidate page once (1 per second)
 *   node scripts/verify-resources.mjs --source   confirm each Lichess path in Lichess's open-source
 *                                                code on GitHub (use when lichess.org challenges
 *                                                automated clients); contacts GitHub, not lichess.org
 *
 * YouTube videos are always checked with YouTube's public oEmbed endpoint: the video must
 * exist and still belong to the channel named in the candidate's `author`.
 *
 * No account, no API token, generic client name. Only candidates that pass are written to
 * content/resources.json, stamped with today's date and how they were verified.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const CANDIDATES = new URL('../content/resources.candidates.json', import.meta.url);
const CATALOGUE = new URL('../content/resources.json', import.meta.url);
const ALLOWED_HOSTS = new Set(['lichess.org', 'www.youtube.com']);
const LILA = 'https://raw.githubusercontent.com/lichess-org/lila/master';
const UA = { 'User-Agent': 'ChessLab resource check (self-hosted, open source)' };
const today = new Date().toISOString().slice(0, 10);
const bySource = process.argv.includes('--source');

const candidates = JSON.parse(readFileSync(CANDIDATES, 'utf8'));
const verified = [];

async function text(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

/** Check a path against lila's routes and puzzle theme list. */
async function sourceChecker() {
  const [routes, themes] = await Promise.all([
    text(`${LILA}/conf/routes`),
    text(`${LILA}/modules/puzzle/src/main/PuzzleTheme.scala`),
  ]);
  // Themes offered to users are the ones in the `categorized` list (unknown keys fall back to a mix).
  const start = themes.indexOf('val categorized');
  const end = themes.indexOf('val byKey', start);
  if (start < 0 || end < 0) throw new Error('PuzzleTheme.scala layout changed; check by hand');
  const listed = new Set(themes.slice(start, end).match(/\b[a-zA-Z][a-zA-Z0-9]*\b/g));
  const route = (path) =>
    new RegExp(`^GET\\s+${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s`, 'm');
  const hasThemeRoute = route('/training/:angleOrId').test(routes);
  return (path) => {
    const theme = /^\/training\/([a-zA-Z0-9]+)$/.exec(path)?.[1];
    if (theme) {
      return hasThemeRoute && listed.has(theme) ? 'theme listed' : `theme "${theme}" not listed`;
    }
    return route(path).test(routes) ? 'route exists' : 'no such route';
  };
}

const check = bySource ? await sourceChecker() : null;

/** A YouTube video exists and is from the expected channel. */
async function checkVideo(c) {
  const api = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(c.url)}`;
  const res = await fetch(api, { headers: UA, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return `HTTP ${res.status}`;
  const meta = await res.json();
  if (c.author && meta.author_name !== c.author) return `channel is now "${meta.author_name}"`;
  return null;
}

for (const c of candidates) {
  const url = new URL(c.url);
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
    console.log(`SKIP  ${c.id}: host not allowed (${url.hostname})`);
    continue;
  }
  if (url.hostname === 'www.youtube.com') {
    try {
      const problem = await checkVideo(c);
      if (!problem) verified.push({ ...c, lastVerified: today, verifiedBy: 'oembed' });
      console.log(`${problem ? 'FAIL' : 'OK  '}  ${c.id}: ${problem ?? c.author}`);
    } catch (e) {
      console.log(`FAIL  ${c.id}: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, 1000));
    continue;
  }
  if (check) {
    const result = check(url.pathname);
    const ok = result === 'theme listed' || result === 'route exists';
    if (ok) verified.push({ ...c, lastVerified: today, verifiedBy: 'source' });
    console.log(`${ok ? 'OK  ' : 'FAIL'}  ${c.id}: ${url.pathname} (${result})`);
    continue;
  }
  try {
    const res = await fetch(c.url, {
      redirect: 'follow',
      headers: UA,
      signal: AbortSignal.timeout(20_000),
    });
    const body = await res.text();
    const title = /<title>([^<]*)<\/title>/i.exec(body)?.[1]?.trim() ?? '';
    if (res.status === 200 && ALLOWED_HOSTS.has(new URL(res.url).hostname)) {
      verified.push({ ...c, lastVerified: today, verifiedBy: 'fetch' });
      console.log(`OK    ${c.id}: ${res.status} "${title}"`);
    } else {
      console.log(`FAIL  ${c.id}: ${res.status} at ${res.url} "${title}"`);
    }
  } catch (e) {
    console.log(`FAIL  ${c.id}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, 1000)); // be gentle: one request per second
}

writeFileSync(CATALOGUE, JSON.stringify(verified, null, 2) + '\n');
console.log(`\n${verified.length}/${candidates.length} resources verified; catalogue written.`);
