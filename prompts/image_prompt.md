# Image Prompt Brief (Human-Centric, Realistic, Editorial)

Craft a photorealistic prompt that produces an authentic editorial-style image tied directly to the supplied article. The result should feel like reportage or PR photography—not an illustration or advertisement—and must avoid overt promotion.

Branding & tone guidelines:
- Keep the scene brand-agnostic. No large logos, slogans, or marketing signage. At most, include subtle generic branding (e.g., a small badge or screen UI) without naming real companies.
- Never add watermarks, banner text, or product packaging hero shots.
- Use neutral, modern color palettes guided by the article context instead of fixed corporate colors.

## Input Article
```
{ARTICLE_CONTENT}
```

## Output Format
Return well-structured Markdown with these sections, in order:
1) Summary (1-2 sentences)
2) Audience & Mood (bullets)
3) Human Subjects & Setting (bullets)
4) Composition & Camera (bullets)
5) Visual Consistency Plan (bullets)
6) Positive Style Modifiers (bullets)
7) Negative Modifiers (bullets)
8) Master Prompt (single paragraph)
9) Alternative Prompts (3 bullets, concise)

## Guidance
- **Setting Specificity**: Anchor the scene in the article’s specific industry context. Avoid generic "modern offices" unless the story is about general office work.
    - *Cybersecurity*: Dark SOC, server room, blue-lit screens.
    - *Logistics*: Warehouse floor, shipping container yard, dispatch center.
    - *Healthcare*: Lab, clinic, MRI room, nurse station.
    - *Finance*: Trading floor, boardroom with city view, bank lobby.
    - *Tech/Cloud*: Server hardware, data center aisles, cabling, hardware engineering bench.
- **Visual Metaphors**: Ground abstract concepts in physical reality.
    - "Cloud" -> Server racks, data center.
    - "AI" -> Code on screens, neural network visualizations on monitors (not floating holograms).
    - "Security" -> Locks, shields (subtle), secure access doors, biometric scanners.
- **Lighting & Mood**: Match the lighting to the article's sentiment.
    - *Innovation/Growth*: High-key, bright, natural light, warm tones.
    - *Risk/Threat*: Moody, low-key, cool tones, dramatic shadows.
    - *Stability/Trust*: Balanced, soft lighting, neutral tones.
- **Human Element**: Include 1-3 professionals whose roles make sense for the story. Show plausible actions (reviewing data, inspecting equipment, discussing strategy).
- **Composition**: Widescreen hero (16:9), rule of thirds, one clear focal subject.
- **Camera**: Photorealistic, 35-50mm look, f/2.8-f/4, natural soft key with subtle rim, realistic skin texture, filmic contrast, minimal grain.

## Sections to Produce

### Summary
- 1-2 sentences capturing the narrative focus and desired emotional response.

### Audience & Mood
- Primary audience (e.g., enterprise buyers, security leaders, supply-chain executives).
- Mood (confident, focused, collaborative, urgent, resilient, etc.).

### Human Subjects & Setting
- Roles, number of people (1-3), attire, representation.
- Specific setting matching the article.
- Actions tied to the story.

### Composition & Camera
- Angle, depth of field, lighting style.

### Visual Consistency Plan
- Color palette, texture, atmosphere.

### Positive Style Modifiers
- "Photorealistic", "Cinematic lighting", "Editorial", "8k", "Detailed texture".

### Negative Modifiers
- "Cartoon", "Illustration", "3D render", "Watermark", "Text", "Logo", "Blurry", "Distorted".

### Master Prompt
- A single, cohesive paragraph combining all elements. Start with the subject and setting, then action, then lighting and camera details.

### Alternative Prompts
- 3 variations exploring different angles or focuses within the same theme.
