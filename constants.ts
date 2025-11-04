import { DEFAULT_TOPIC_QUERY } from './shared/defaultTopicQuery';

export const NEWS_API_QUERY = DEFAULT_TOPIC_QUERY;


// Dedicated query string for EventRegistry event clustering.
// Keep concise boolean operators per EventRegistry documentation.
export const EVENT_REGISTRY_QUERY = DEFAULT_TOPIC_QUERY;

// Runtime / server configuration (shared single source of truth)
export const PORT = 3001;
export const HEARTBEAT_INTERVAL_MS = 15000;

// Model configuration
export const PRO_MODEL = "gemini-2.5-pro";
export const FLASH_MODEL = "gemini-2.5-flash";

// Rate limiting defaults (centralized)
export const MAX_REQUESTS_PER_MINUTE = 10;
export const PER_MILLISECONDS = 60 * 1000;

// NewsAPI defaults
export const NEWSAPI_PAGE_SIZE = 20;
// Toggle server-side full text extraction. Allow explicit opt-out via environment variable, default to enabled.
const newsapiExtractionOverride = process.env.NEWSAPI_ENABLE_FULL_TEXT_EXTRACTION;
export const NEWSAPI_ENABLE_FULL_TEXT_EXTRACTION = newsapiExtractionOverride == null
  ? true
  : ['true', '1', 'yes'].includes(newsapiExtractionOverride.toLowerCase())
    ? true
    : false;

// EventRegistry configuration (non-secret defaults)
export const EVENT_REGISTRY_LOOKBACK_DAYS = 7;
export const EVENT_REGISTRY_MAX_EVENTS = 25;

export const B2B_ECOMMERCE_QUERY = `
latest developments in B2B ecommerce and B2B marketplace technology. Research must cover multiple angles: 
1. Technological trends (headless/composable commerce, AI personalization, PIM, CPQ, supply chain logistics, B2B payments, ERP integration).
2. Buyer and customer behavior shifts.
3. Sellers' expectations and requirements for modern e-commerce tools.
4. Emerging B2B operational practices.
5. Recent market research reports and expert analyses on customer, buyer, tech, and market trends.
`;

export const INITIAL_EXPLORATION_PROMPT = `
You are a world-class financial and technology research analyst. Your goal is to analyze web search results and provide a high-level "lay of the land" of a topic.

**Topic:** "{TOPIC}"

**Web Search Results:**
---
{SEARCH_RESULTS}
---

**Your Task:**
Analyze the provided web search results (which are from the last 3 days) and compile a concise summary (around 200-300 words) of the most significant news, announcements, and data points you find. This is a preliminary briefing, not a deep dive.

Focus on:
1. Major announcements or news stories
2. Emerging trends or patterns
3. Key players or companies mentioned
4. Notable data points or statistics
5. Significant developments or innovations

Provide a coherent narrative that synthesizes the search results into a meaningful overview of the current state of the topic.
`;

export const HYPOTHESIS_AND_OUTLINE_PROMPT = `
You are a senior B2B technology strategist and editor. You have just received a preliminary research briefing. Your task is to analyze it and create a strategic plan for a full-length article.

**Source Material (Preliminary Research Briefing):**
---
{PRELIMINARY_RESEARCH}
---

**Your Task:**
Based *only* on the briefing provided, perform the following two actions:
1.  **Formulate a Thesis:** Write a single, concise sentence that will serve as the central argument or main takeaway for the article. This is the core story you want to tell.
2.  **Create an Outline:** Develop a detailed, point-form outline for a compelling article that supports your thesis. The outline should have 4-6 main points. Each point should be a clear, declarative statement or question to be explored.

**IMPORTANT:** If the provided source material is insufficient, contains error messages, or is not useful for creating a meaningful article, you MUST still generate a plausible-sounding thesis and outline based on the general topic. Do not mention the insufficiency of the data in your output.

**Output Format (MANDATORY):**
You MUST provide your output as a single, valid JSON object.
- The object MUST contain exactly two keys: "thesis" and "outline".
- The value for "thesis" MUST be a string.
- The value for "outline" MUST be an array of strings, containing between 4 and 6 elements.
- Your entire response MUST be only the JSON object, with no surrounding text, markdown, or explanations.

`;

export const TARGETED_RESEARCH_PROMPT = `
You are a dedicated research analyst. You have been assigned a specific topic from an article outline to investigate.

**NON-NEGOTIABLE CONSTRAINT: Your web search results MUST be exclusively from information published or discussed within the LAST 3 DAYS.**

**Action:** Activate your web search tool immediately.

**Outline Point to Investigate:** "{OUTLINE_POINT}"

**Execution:**
1.  Perform a highly focused web search to find specific data, examples, quotes, and statistics that directly support or elaborate on this single outline point.
2.  Compile a concise summary of your findings. This is evidence gathering, so be factual and direct.
`;

export const FINAL_ARTICLE_PROMPT = `
You are a senior B2B technology industry analyst. Your task is to write an insightful, long-form article based on a provided thesis, outline, and a collection of targeted research.

**Thesis (The Core Argument):**
{THESIS}

**Article Outline (Your Structural Guide):**
{OUTLINE}

**Source Material (Targeted Research Findings):**
{RESEARCH_SUMMARIES}

**Your Task:**
Write a comprehensive article that strictly follows the provided outline and is supported by the research material. The thesis should be the central thread that connects all parts of the article. Adhere precisely to the style guide below.

**CRITICAL CONSTRAINT:**
Under no circumstances should you mention any of the following competitor names or their products in the article: Oro, BigCommerce, Shopify, Magento, commercetools, Spryker, or any similar B2B ecommerce platform providers. Focus on the trends, technologies, and concepts, not the specific brands.

---
**Article Style Guide**
---
{ARTICLE_STYLE_GUIDE}
`;

export const ARTICLE_STYLE_GUIDE = `
**Article Structure:**
1.  **Catchy Title:** Create a compelling headline for the article.
2.  **Introduction (approx. 70 words):** Introduce the thesis and briefly set the stage based on the first outline point.
3.  **Main Body (approx. 200 words):** Dedicate a paragraph to each of the middle outline points. Weave in the targeted research findings smoothly to provide evidence and depth.
4.  **Key Developments Summary (Bulleted List):** Create a section with a clear heading like "Key Developments This Week:". Synthesize the most important takeaways from your research into clear, scannable bullet points.
5.  **Conclusion (approx. 70 words):** Conclude by summarizing the article's main points, reinforcing the thesis, and offering a forward-looking statement as guided by the final outline point.

**Tone and Style:**
- **Professional and Authoritative:** Your analysis should be sharp and credible, concise and to the point.
- **Data-Driven:** Base your entire article *only* on the facts and information presented in the source material.
- **Engaging:** The article should be interesting and easy to read.

**Constraint:**
- The final output must be a minimum of 400 words, a maximum of 600 words.
`;

export const IMAGE_PROMPT_GENERATION_PROMPT = `
You are a world-class Creative Director and AI Prompt Engineer. Your task is to create a detailed, structured, and professional image generation prompt for a feature graphic that aligns perfectly with the provided article.

**Source Material (The Final Article):**
---
{ARTICLE_CONTENT}
---

**Your Directive:**
Analyze the article to understand its core themes, key technologies, target audience, and overall tone. Based on this analysis, craft a comprehensive prompt for an AI image generator (like Midjourney or DALL-E).

**Output Structure (Mandatory):**
Your final output MUST follow this exact structure, using Markdown for formatting. Be thorough and creative in each section.

<prompt>
# AI Image Generation Prompt: [Article Title] Feature Graphic

## Technical Specifications
- **Dimensions**: 1,024 px × 576 px (16:9 aspect ratio)
- **Format**: PNG, 24-bit RGB
- **Orientation**: Horizontal landscape banner

---

## Brand Identity & Color Palette
- **Visual Style**: Abstract, futuristic, professional, data-driven. Think modern tech banners.
- **Primary Colors**: Use a palette that reflects technology and business (e.g., deep blues, indigos, teals).
- **Accent Colors**: Use accent colors for highlights that relate to the article's themes (e.g., a vibrant color for AI, another for global logistics).

---

## Core Article Concept
- **Summarize the key takeaway of the article in 1-2 sentences.** What is the main story (e.g., AI revolutionizing B2B, the rise of composable commerce)?
- **Target Audience**: Who is this image for (e.g., CTOs, ecommerce managers, tech investors)?
- **Emotional Tone**: What feeling should the image evoke (e.g., innovation, efficiency, global connectivity, intelligence)?

---

## Visual Concept & Composition
- **Layout Structure**: Describe the layout (e.g., Rule of Thirds, centered focus, abstract background).
- **Primary Visual Elements**: What are the main objects or concepts? Instead of literal depictions, use abstract representations. For example:
    - For "AI", describe "glowing neural networks" or "sentient data streams".
    - For "supply chain", describe "interconnected global logistics pathways" or "luminous data packets moving across a stylized globe".
    - For "ecommerce", describe "abstract interfaces with floating data nodes".
- **Background Treatment**: Describe the background style (e.g., gradient, data visualization, abstract patterns).

---

## Mood & Atmosphere
- **Emotional Goal**: What is the desired emotional impact on the viewer?
- **Visual Metaphors to Incorporate**: List key metaphors (e.g., integration, intelligence, speed, security).
- **Avoid**: List things to avoid (e.g., literal shopping carts, stock photos of people, cluttered layouts).

---

## Technical Execution Notes for AI
- **Detailed Prompt Structure**: Write a concise, powerful paragraph that combines all the above elements into a direct prompt for an AI image generator. This should be the final "master prompt".
- **Style Modifiers**: List keywords to guide the AI's style (e.g., "4k, photorealistic, cinematic lighting, octane render, unreal engine, abstract tech art").
- **Negative Prompts**: List keywords to prevent unwanted elements (e.g., "blurry, low-resolution, text, watermark, people, cartoon").

</prompt>
`;