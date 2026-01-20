import axios from 'axios';
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';

export interface ScrapedMetadata {
  title: string;
  description: string;
  content?: string;
  url: string;
}

export const scrapeMetadata = async (url: string): Promise<ScrapedMetadata> => {
  try {
    const response = await axios.get(url, {
      timeout: 10000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      },
    });

    const virtualConsole = new VirtualConsole();
    // Suppress CSS parsing errors and other jsdom noise
    virtualConsole.on('error', () => {});
    virtualConsole.on('warn', () => {});
    virtualConsole.on('jsdomError', () => {});

    const dom = new JSDOM(response.data, { url, virtualConsole });
    const doc = dom.window.document;

    const title = doc.querySelector('title')?.textContent?.trim() || 
                  doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || 
                  '';

    const description = doc.querySelector('meta[name="description"]')?.getAttribute('content') || 
                        doc.querySelector('meta[property="og:description"]')?.getAttribute('content') || 
                        '';

    // Attempt to extract main content using Readability
    let content = '';
    try {
      const reader = new Readability(doc);
      const article = reader.parse();
      if (article) {
        content = article.textContent.trim().slice(0, 2000); // Limit content length for prompt context
      }
    } catch (e) {
      // Ignore readability errors
    }

    return {
      title,
      description,
      content,
      url,
    };
  } catch (error) {
    throw new Error(`Failed to scrape URL: ${(error as Error).message}`);
  }
};
