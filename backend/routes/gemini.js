import express from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';
import fetch from 'node-fetch';
import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const router = express.Router();

let genAI = null;

// Lazy initializer to avoid import order issues with dotenv
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const tryLoadKeyFromFiles = () => {
  const candidates = [
    join(process.cwd(), '.env'),
    join(process.cwd(), 'backend', '.env'),
    join(__dirname, '..', '.env'),
    join(__dirname, '..', 'backend', '.env'),
  ];
  for (const p of candidates) {
    try {
      if (existsSync(p)) {
        const content = readFileSync(p, 'utf8');
        const match = content.match(/^GEMINI_API_KEY\s*=\s*(.*)$/m);
        if (match && match[1]) {
          const val = match[1].trim();
          if (val) {
            process.env.GEMINI_API_KEY = val;
            console.log('🔑 Loaded GEMINI_API_KEY from', p.replace(process.cwd(), '.'));
            return val;
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
};

const ensureGeminiInitialized = () => {
  if (genAI) return true;
  try {
    let rawKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!rawKey) rawKey = tryLoadKeyFromFiles() || '';
    const isValid = rawKey && rawKey !== 'your-gemini-api-key-here' && rawKey !== 'undefined' && rawKey.length > 25;
    if (!isValid) {
      console.log('⚠️ GEMINI_API_KEY not configured properly');
      return false;
    }
    genAI = new GoogleGenerativeAI(rawKey, { apiVersion: 'v1beta' });
    console.log('🤖 Gemini AI SDK initialized successfully');
    return true;
  } catch (e) {
    console.error('❌ Failed to initialize Gemini SDK:', e.message);
    return false;
  }
};

// Lightweight spellcheck/grammar polish using a deterministic low-temp pass
const proofreadWithGemini = async (text) => {
  if (!ensureGeminiInitialized() || !text || text.length < 10) return text;
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro-latest' });
    const instruction = `You are a proofreader. Correct spelling and minor grammar only.\n- Preserve meaning and technical accuracy.\n- Do not expand or add new content.\n- Keep any code blocks or inline code unchanged.\n- Return ONLY the corrected text, no markdown, no explanations.`;
    const result = await model.generateContent({
      contents: [{ parts: [{ text: `${instruction}\n\nTEXT:\n${text}` }] }],
      generationConfig: { temperature: 0.1, topK: 20, topP: 0.8, maxOutputTokens: Math.min(2200, Math.ceil(text.length * 1.1)) }
    });
    const cleaned = await result.response.text();
    // Basic sanity check: prefer cleaned if it's not drastically shorter
    if (cleaned && cleaned.length > text.length * 0.6) return cleaned;
    return text;
  } catch {
    // As a fallback, try REST v1beta with flash-latest
    try {
      const key = (process.env.GEMINI_API_KEY || '').trim();
      if (!key) return text;
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${encodeURIComponent(key)}`;
      const instruction = `Correct spelling and minor grammar only; keep content and code unchanged. Return plain text.`;
      const resp = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: `${instruction}\n\n${text}` }] }], generationConfig: { temperature: 0.1, topK: 20, topP: 0.8, maxOutputTokens: Math.min(2000, Math.ceil(text.length * 1.1)) } }) });
      if (!resp.ok) return text;
      const data = await resp.json();
      const cleaned = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      return cleaned && cleaned.length > text.length * 0.6 ? cleaned : text;
    } catch {
      return text;
    }
  }
};

router.post('/', async (req, res) => {
  const { prompt, context, problemData } = req.body;
  
  // Ensure Gemini is initialized (lazy init allows env to load first)
  if (!ensureGeminiInitialized()) {
    console.log('❌ Gemini AI not initialized - API key missing or invalid');
    return res.status(500).json({ 
      error: 'AI service not available',
      message: 'Gemini API key is not configured properly. Please contact support.'
    });
  }
  
  console.log('🔑 Using Gemini AI for request');
  
  try {
    // Guidance and conservative generation settings to reduce typos
    const GENERATION_CONFIG = {
      temperature: 0.2,
      topK: 20,
      topP: 0.8,
      maxOutputTokens: 2048,
    };

    const QUALITY_GUIDANCE = `\n\nQUALITY AND STYLE REQUIREMENTS:\n- Use clear, concise English with correct spelling and grammar.\n- Avoid typos, random symbols, and stray characters.\n- Prefer short paragraphs and bullet points when helpful.\n- Only include code if explicitly asked. If code is included, keep it plain text without Markdown fences.`;

    // Try preferred high-quality model first; fallback below if unavailable
    const preferredModel = "gemini-1.5-pro-latest";
    const model = genAI.getGenerativeModel({ model: preferredModel });
    
    // Construct a comprehensive context for the AI
    let fullContext = '';
    
    if (problemData) {
      fullContext = `
PROBLEM CONTEXT:
Title: ${problemData.title}
Difficulty: ${problemData.difficulty}
Description: ${problemData.description}

Tags: ${problemData.tags ? problemData.tags.join(', ') : 'N/A'}
Companies: ${problemData.companies ? problemData.companies.join(', ') : 'N/A'}

${problemData.constraints ? `Constraints: ${problemData.constraints}` : ''}

${problemData.examples && problemData.examples.length > 0 ? 
  `Examples:\n${problemData.examples.map((ex, i) => 
    `Example ${i + 1}:\nInput: ${ex.input}\nOutput: ${ex.output}\n${ex.explanation ? `Explanation: ${ex.explanation}` : ''}`
  ).join('\n\n')}` : ''}

You are an AI coding assistant helping with this specific problem. Provide helpful guidance about algorithms, data structures, approach, and optimization techniques relevant to this problem. Do not provide the complete solution code unless explicitly asked. Focus on explaining concepts, giving hints, and helping the user understand the problem better.${QUALITY_GUIDANCE}

USER QUESTION: ${prompt}
`;
    } else if (context) {
      fullContext = `${context}${QUALITY_GUIDANCE}\n\nUSER QUESTION: ${prompt}`;
    } else {
      fullContext = `${prompt}${QUALITY_GUIDANCE}`;
    }

    try {
      const result = await model.generateContent({
        contents: [{ parts: [{ text: fullContext }] }],
        generationConfig: GENERATION_CONFIG,
      });

      const text = await result.response.text();
      const polished = await proofreadWithGemini(text);
      return res.json({ reply: polished });
    } catch (sdkErr) {
      // Fallback to v1beta REST if SDK/model version mismatch
      const msg = String(sdkErr?.message || '').toLowerCase();
      const shouldFallback = msg.includes('404') || msg.includes('not found');
      if (!shouldFallback) {
        throw sdkErr;
      }

      const key = (process.env.GEMINI_API_KEY || '').trim();
      const modelCandidates = [
        'gemini-1.5-pro-latest',
        'gemini-1.5-flash-latest',
        'gemini-2.0-flash',
        'gemini-2.0-flash-lite'
      ];
      for (const m of modelCandidates) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(key)}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: fullContext }] }], generationConfig: GENERATION_CONFIG })
        });
        if (!resp.ok) {
          const bodyTxt = await resp.text();
          if (resp.status === 404) {
            continue; // try next model
          }
          throw new Error(`REST v1beta error ${resp.status}: ${bodyTxt}`);
        }
        const data = await resp.json();
        const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response received.';
        const polished = await proofreadWithGemini(reply);
        return res.json({ reply: polished, model: m });
      }
      throw new Error('No compatible Gemini model available for this API key');
    }
  } catch (err) {
    console.error('❌ Gemini API error:', err);
    res.status(500).json({ reply: 'Something went wrong while generating AI response.' });
  }
});

export default router;
