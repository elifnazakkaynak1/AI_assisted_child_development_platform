async function generateSummary({ role, records = [] }) {
  const mode = process.env.AI_MODE || 'mock';

  if (mode === 'mock') {
    return {
      label: 'AI-generated',
      role,
      text: `Mock summary for ${role}: ${records.length} record(s) reviewed. This is a suggestion only; a human makes the decision.`,
      sources: records.map((record) => record.id),
    };
  }

  throw new Error(`AI mode "${mode}" is not implemented yet`);
}

function buildPrompt(role, records) {
  const audience =
    role === 'parent'
      ? 'Write in simple, supportive language for a parent.'
      : 'Write in concise, professional language for a specialist.';

  return [
    "You summarize records about a child's development.",
    'Use only the records given below.',
    'Do not diagnose, recommend treatment or make decisions.',
    'Present the summary as a suggestion for a human to review.',
    'Answer in Turkish.',
    audience,
    '',
    'Records (JSON):',
    JSON.stringify(records),
  ].join('\n');
}

async function callGemini(prompt) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;

  if (!apiKey || !model) {
    throw new Error('GEMINI_API_KEY and GEMINI_MODEL must be set');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Gemini request failed with status ${response.status}`);
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      throw new Error('Gemini returned an empty response');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function generateSummary({ role, records = [] }) {
  const mode = process.env.AI_MODE || 'mock';
  const sources = records.map((record) => record.id);

  if (mode === 'mock') {
    return {
      label: 'AI-generated',
      role,
      text: `Mock summary for ${role}: ${records.length} record(s) reviewed. This is a suggestion only; a human makes the decision.`,
      sources,
    };
  }

  if (mode === 'gemini') {
    const text = await callGemini(buildPrompt(role, records));
    return { label: 'AI-generated', role, text, sources };
  }

  throw new Error(`AI mode "${mode}" is not implemented`);
}

module.exports = { generateSummary };    