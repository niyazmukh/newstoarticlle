import fs from 'node:fs/promises';
import path from 'node:path';

const cache = new Map<string, string>();

export const loadPrompt = async (filename: string): Promise<string> => {
  if (cache.has(filename)) {
    return cache.get(filename)!;
  }
  const absolute = path.join(process.cwd(), 'prompts', filename);
  const content = await fs.readFile(absolute, 'utf-8');
  cache.set(filename, content);
  return content;
};
