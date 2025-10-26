import express from 'express';
import axios from 'axios';
import { GoogleGenerativeAI } from '@google/generative-ai';

const router = express.Router();

let genAI = null;

function generateHeuristicHelp(prompt, problemData, context) {
  const text = [prompt, context, problemData?.description, problemData?.title]
    .filter(Boolean)
    .join(' \n ')
    .toLowerCase();

  const tips = [];
  tips.push('I could not reach the AI service right now, so here is a concise, hand-written guide tailored to your question.');

  if (text.includes('sorted') && (text.includes('array') || text.includes('arrays'))) {
    tips.push('- Use two pointers to traverse both arrays; advance the pointer with the smaller value, append elements accordingly.');
    tips.push('- To produce a union without duplicates, skip equal neighboring values before pushing.');
    tips.push('- Time O(n + m), extra space O(1) aside from output.');
  }
  if (text.includes('two sum')) {
    tips.push('- Use a hash map from value->index; for each element x, check map for target-x.');
    tips.push('- Time O(n), space O(n).');
  }
  if (text.includes('subsequence') || text.includes('lcs')) {
    tips.push('- Classic DP: dp[i][j] = 1 + dp[i-1][j-1] if a[i-1]==b[j-1] else max(dp[i-1][j], dp[i][j-1]).');
    tips.push('- Space optimize to two rows if needed.');
  }
  if (text.includes('four sum') || text.includes('k sum')) {
    tips.push('- Sort, then reduce k-sum recursively; for 4-sum, fix i and j, then two-pointer on the tail.');
    tips.push('- Deduplicate by skipping equal numbers at each level.');
  }
  if (text.includes('graph') || text.includes('bfs') || text.includes('dfs')) {
    tips.push('- Choose BFS for shortest path in unweighted graphs; DFS for traversal/connected components.');
  }
  if (tips.length <= 1) {
    tips.push('- Break the problem into input parsing, core algorithm, and validation (edge cases, empty inputs, extremes).');
    tips.push('- Identify constraints; select data structures that give you the required operations in O(1)/O(log n).');
    tips.push('- Start with a brute force, then optimize using hashing, sorting + two pointers, or prefix sums/DP as applicable.');
  }
  return tips.join('\n');
}

// Initialize Gemini AI if API key is available
if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your-gemini-api-key-here' && process.env.GEMINI_API_KEY.length > 10) {
  genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  console.log('🤖 Gemini AI SDK initialized successfully');
} else {
  console.log('⚠️ GEMINI_API_KEY not configured properly');
}

router.post('/', async (req, res) => {
  const { prompt, context, problemData } = req.body;
  try {
    console.log('🧠 /api/gemini request body keys:', Object.keys(req.body || {}))
  } catch (_) {}
  
  // Lazily initialize in case env was loaded after import
  if (!genAI && process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.length > 10) {
    try {
      genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
      console.log('🤖 Gemini AI SDK lazily initialized in route handler')
    } catch (e) {
      console.log('❌ Failed to initialize Gemini in handler:', e?.message || String(e))
    }
  }

  // Ensure we at least have the API key
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.length < 10) {
    console.log('❌ GEMINI_API_KEY missing');
    return res.status(500).json({ 
      error: 'AI service not available',
      message: 'Gemini API key is not configured properly. Please contact support.'
    });
  }
  
  console.log('🔑 Using Gemini AI for request');
  
  try {
    // Construct context ONCE and reuse for REST/SDK paths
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

You are an AI coding assistant helping with this specific problem. Provide helpful guidance about algorithms, data structures, approach, and optimization techniques relevant to this problem. Do not provide the complete solution code unless explicitly asked. Focus on explaining concepts, giving hints, and helping the user understand the problem better.

USER QUESTION: ${prompt}
`;
    } else if (context) {
      fullContext = `${context}\n\nUSER QUESTION: ${prompt}`;
    } else {
      fullContext = prompt;
    }

    // Primary path: call REST v1beta to avoid SDK version issues
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${process.env.GEMINI_API_KEY}`;
    const restPayload = {
      contents: [{ parts: [{ text: fullContext }] }],
      generationConfig: {
        temperature: 0.7,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 2048,
      },
    };
    let chosenModel = 'gemini-1.5-flash-latest';
    const candidates = [
      'gemini-2.0-flash',
      'gemini-2.0-flash-exp',
      'gemini-1.5-flash-latest',
      'gemini-1.5-flash',
      'gemini-1.5-flash-001',
      'gemini-1.5-flash-8b',
      'gemini-1.5-pro-latest',
      'gemini-1.5-pro',
      'gemini-pro'
    ];
    let succeeded = false;
    for (const modelName of candidates) {
      try {
        chosenModel = modelName;
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${process.env.GEMINI_API_KEY}`;
        const r = await axios.post(url, restPayload, { timeout: 60000 });
        const t = r.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (t && t.trim()) {
          return res.json({ reply: t });
        }
      } catch (errModel) {
        const st = errModel?.response?.status;
        console.log(`⚠️ Model ${modelName} failed`, st, errModel?.response?.data?.error || errModel?.message);
      }
    }
    if (!succeeded) {
      // Original single-attempt path err logging
      const restResponse = await axios.post(apiUrl, restPayload, { timeout: 60000 });
      const restText = restResponse.data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (restText && restText.trim().length > 0) {
        return res.json({ reply: restText });
      }
    }
    if (!succeeded) {
      // If still not successful, proceed to discovery
      const primaryErr = new Error('All candidate models failed');
      const status = primaryErr?.response?.status;
      const data = primaryErr?.response?.data;
      console.log('⚠️ Primary model failed', { status, data });
      // Discover available models and try the first suitable one
      try {
        const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY}`;
        const listRes = await axios.get(listUrl, { timeout: 30000 });
        const models = listRes.data?.models || [];
        const preferred = models.find(m => (m.supportedGenerationMethods || []).includes('generateContent') && /flash|pro/i.test(m.name)) || models.find(m => (m.supportedGenerationMethods || []).includes('generateContent'));
        if (preferred) {
          chosenModel = preferred.name.replace('models/', '');
          console.log('🔎 Using discovered model:', chosenModel);
          const altUrl = `https://generativelanguage.googleapis.com/v1beta/models/${chosenModel}:generateContent?key=${process.env.GEMINI_API_KEY}`;
          const altRes = await axios.post(altUrl, restPayload, { timeout: 60000 });
          const altText = altRes.data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (altText && altText.trim()) {
            return res.json({ reply: altText });
          }
        }
      } catch (discoverErr) {
        console.log('❌ Model discovery failed:', discoverErr?.response?.data || discoverErr?.message || String(discoverErr));
      }
    }

    // Fallback to SDK if REST returns empty
    let model = genAI?.getGenerativeModel({ model: "gemini-1.5-flash" });

    let result = await model.generateContent({
      contents: [{ parts: [{ text: fullContext }] }],
      generationConfig: {
        temperature: 0.7,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 2048, // Increased for more detailed responses
      },
    });

    let response = await result.response.text();
    if (!response || response.trim().length === 0) {
      response = 'The AI did not return any text.'
    }
    return res.json({ reply: response });
  } catch (err) {
    const message = err?.message || String(err)
    const status = err?.response?.status
    const data = err?.response?.data
    if (status || data) {
      console.error('❌ Gemini REST error details:', { status, data })
    }
    console.error('❌ Gemini API error:', message)
    // Try alt v1beta model name if REST said not found
    if ((status === 404 || message.includes('not found')) && process.env.GEMINI_API_KEY) {
      try {
        console.log('🔄 Trying alternate model: gemini-1.5-flash-latest (v1beta)')
        const altUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash-latest:generateContent?key=${process.env.GEMINI_API_KEY}`
        const altRes = await axios.post(altUrl, {
          contents: [{ parts: [{ text: context ? `${context}\n\nUSER QUESTION: ${prompt}` : prompt }] }]
        })
        const altText = altRes.data?.candidates?.[0]?.content?.parts?.[0]?.text
        if (altText) return res.json({ reply: altText })
      } catch (altErr) {
        console.error('❌ Alternate v1beta model failed:', altErr?.response?.data || altErr?.message || String(altErr))
      }
    }
    // Try fallback model if 404/not found
    if (message.includes('not found') || message.includes('404')) {
      try {
        console.log('🔄 Falling back to model: gemini-pro')
        const fallback = genAI.getGenerativeModel({ model: 'gemini-pro' })
        const result = await fallback.generateContent({
          contents: [{ parts: [{ text: context ? `${context}\n\nUSER QUESTION: ${prompt}` : prompt }] }],
        })
        const text = await result.response.text()
        return res.json({ reply: text || 'Received empty response from fallback model.' })
      } catch (fallbackErr) {
        console.error('❌ Fallback model also failed:', fallbackErr?.message || String(fallbackErr))
      }
    }
    // Final graceful fallback: return heuristic guidance so UI still gets an answer
    const fallbackText = generateHeuristicHelp(prompt, problemData, context)
    const devDetails = process.env.NODE_ENV !== 'production' ? { error: message } : {}
    return res.status(200).json({ reply: fallbackText, ...devDetails });
  }
});

export default router;
