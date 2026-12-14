import type {
  BossStoryDocument,
  EpilogueDocument,
  HistoryDossier,
  HistorySection,
} from './types';

function splitLines(markdown: string): string[] {
  return markdown.replace(/\r\n?/g, '\n').split('\n');
}

function parseTitleAndLines(
  markdown: string,
  fallbackTitle: string,
  fallbackLines: readonly string[],
): { readonly title: string; readonly lines: readonly string[] } {
  const rawLines = splitLines(markdown);
  let title = '';
  const bodyLines: string[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (title.length === 0 && trimmed.startsWith('# ')) {
      title = trimmed.slice(2).trim();
      continue;
    }
    if (trimmed.startsWith('#')) {
      continue;
    }
    const cleaned = trimmed.replace(/^(?:>\s+|[-*]\s+)/, '').trim();
    if (cleaned.length > 0) {
      bodyLines.push(cleaned);
    }
  }

  return {
    title: title.length > 0 ? title : fallbackTitle,
    lines: bodyLines.length > 0 ? bodyLines : fallbackLines,
  };
}

export function parseHistoryDossierMarkdown(
  markdown: string,
  fallback: HistoryDossier,
): HistoryDossier {
  const rawLines = splitLines(markdown);
  let title = '';
  let subtitle = '';
  const sections: HistorySection[] = [];
  let currentHeading: string | null = null;
  let currentParagraphs: string[] = [];

  const flushSection = (): void => {
    if (currentHeading === null) {
      return;
    }
    const body = currentParagraphs.join(' ').trim();
    if (currentHeading.length > 0 && body.length > 0) {
      sections.push({ heading: currentHeading, body });
    }
    currentHeading = null;
    currentParagraphs = [];
  };

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (trimmed.startsWith('# ')) {
      if (title.length === 0) {
        title = trimmed.slice(2).trim();
      }
      continue;
    }
    if (trimmed.startsWith('>')) {
      if (subtitle.length === 0 && currentHeading === null) {
        subtitle = trimmed.slice(1).trim();
      }
      continue;
    }
    if (trimmed.startsWith('## ')) {
      flushSection();
      currentHeading = trimmed.slice(3).trim();
      continue;
    }
    if (currentHeading !== null) {
      currentParagraphs.push(trimmed);
    }
  }
  flushSection();

  return {
    title: title.length > 0 ? title : fallback.title,
    subtitle: subtitle.length > 0 ? subtitle : fallback.subtitle,
    sections: sections.length > 0 ? sections : fallback.sections,
  };
}

export function parseBossStoryMarkdown(
  markdown: string,
  fallback: BossStoryDocument,
): BossStoryDocument {
  return parseTitleAndLines(markdown, fallback.title, fallback.lines);
}

export function parseEpilogueMarkdown(
  markdown: string,
  fallback: EpilogueDocument,
): EpilogueDocument {
  return parseTitleAndLines(markdown, fallback.title, fallback.lines);
}
