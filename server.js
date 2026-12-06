const path = require('path');
const express = require('express');
const {
  DEFAULT_OLLAMA_URL,
  checkOllamaHealth,
  generateWithOllama
} = require('./src/ollamaService');
const {
  buildGenerationMessages,
  buildRefineMessages,
  extractJsonObject,
  parseGenerationResponse
} = require('./src/promptBuilder');
const { analyzeEmail } = require('./src/qualityAnalyzer');
const { generateDemoEmails, refineDemoEmail } = require('./src/demoFallback');

function createApp() {
  const app = express();
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', async (req, res) => {
    const ollamaUrl = req.query.ollamaUrl || DEFAULT_OLLAMA_URL;
    const health = await checkOllamaHealth(ollamaUrl);
    res.json({
      ok: true,
      server: 'cold-email-writer',
      ollama: health
    });
  });

  app.get('/api/models', async (req, res) => {
    const ollamaUrl = req.query.ollamaUrl || DEFAULT_OLLAMA_URL;
    const health = await checkOllamaHealth(ollamaUrl);
    if (!health.connected) {
      return res.status(503).json({
        connected: false,
        baseUrl: health.baseUrl,
        models: [],
        error: health.error
      });
    }
    return res.json({
      connected: true,
      baseUrl: health.baseUrl,
      models: health.models
    });
  });

  app.post('/api/analyze', (req, res) => {
    const { subject, body, recipientName, recipientCompany, lengthTarget } = req.body || {};
    const analysis = analyzeEmail({
      subject: typeof subject === 'string' ? subject : '',
      body: typeof body === 'string' ? body : '',
      recipientName: typeof recipientName === 'string' ? recipientName : '',
      recipientCompany: typeof recipientCompany === 'string' ? recipientCompany : '',
      lengthTarget: typeof lengthTarget === 'string' ? lengthTarget : 'medium'
    });
    res.json(analysis);
  });

  app.post('/api/generate', async (req, res) => {
    const body = req.body || {};
    const {
      ollamaUrl = DEFAULT_OLLAMA_URL,
      model = 'llama3.2',
      temperature = 0.7,
      demoMode = false
    } = body;

    if (!body.valueProposition || !String(body.valueProposition).trim()) {
      return res.status(400).json({
        error: 'Please provide your Value Proposition / Offer before generating emails.'
      });
    }

    try {
      let result;
      let source = 'ollama';
      let meta = { model, totalDurationMs: null, evalCount: null };

      if (demoMode) {
        result = generateDemoEmails(body);
        source = 'demo';
        meta = { model: 'offline-demo-template', totalDurationMs: 12, evalCount: null };
      } else {
        const { systemPrompt, userPrompt } = buildGenerationMessages(body);
        const completion = await generateWithOllama({
          baseUrl: ollamaUrl,
          model,
          systemPrompt,
          userPrompt,
          temperature,
          formatJson: true
        });
        result = parseGenerationResponse(completion.content, body);
        meta = {
          model: completion.model,
          totalDurationMs: completion.totalDurationMs,
          evalCount: completion.evalCount
        };
      }

      const analyzedVariants = result.variants.map((variant) => ({
        ...variant,
        analysis: analyzeEmail({
          subject: variant.subject,
          body: variant.body,
          recipientName: body.recipientName,
          recipientCompany: body.recipientCompany,
          lengthTarget: body.length || 'medium'
        })
      }));

      const analyzedFollowUp = result.followUp
        ? {
            ...result.followUp,
            analysis: analyzeEmail({
              subject: result.followUp.subject,
              body: result.followUp.body,
              recipientName: body.recipientName,
              recipientCompany: body.recipientCompany,
              lengthTarget: 'short'
            })
          }
        : null;

      return res.json({
        source,
        meta,
        variants: analyzedVariants,
        followUp: analyzedFollowUp
      });
    } catch (err) {
      return res.status(502).json({
        error: err.message || 'Failed to generate cold emails with Ollama.'
      });
    }
  });

  app.post('/api/refine', async (req, res) => {
    const body = req.body || {};
    const {
      subject = '',
      body: emailBody = '',
      action = '',
      customInstruction = '',
      ollamaUrl = DEFAULT_OLLAMA_URL,
      model = 'llama3.2',
      temperature = 0.5,
      demoMode = false,
      recipientName = '',
      recipientCompany = '',
      lengthTarget = 'medium'
    } = body;

    if (!emailBody.trim()) {
      return res.status(400).json({ error: 'Email body cannot be empty when refining.' });
    }

    try {
      if (demoMode) {
        const demoResult = refineDemoEmail({ subject, body: emailBody, action, customInstruction });
        if (action === 'subject_lines') {
          return res.json({ source: 'demo', ...demoResult });
        }
        return res.json({
          source: 'demo',
          ...demoResult,
          analysis: analyzeEmail({
            subject: demoResult.subject,
            body: demoResult.body,
            recipientName,
            recipientCompany,
            lengthTarget
          })
        });
      }

      const { systemPrompt, userPrompt } = buildRefineMessages({
        subject,
        body: emailBody,
        action,
        customInstruction
      });

      const completion = await generateWithOllama({
        baseUrl: ollamaUrl,
        model,
        systemPrompt,
        userPrompt,
        temperature,
        formatJson: true
      });

      const parsed = extractJsonObject(completion.content);

      if (action === 'subject_lines') {
        const subjectLines = Array.isArray(parsed.subjectLines)
          ? parsed.subjectLines.map((s) => String(s).trim()).filter(Boolean)
          : [];
        return res.json({
          source: 'ollama',
          model: completion.model,
          subjectLines
        });
      }

      const nextSubject = typeof parsed.subject === 'string' && parsed.subject.trim() ? parsed.subject.trim() : subject;
      const nextBody = typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : emailBody;

      return res.json({
        source: 'ollama',
        model: completion.model,
        subject: nextSubject,
        body: nextBody,
        analysis: analyzeEmail({
          subject: nextSubject,
          body: nextBody,
          recipientName,
          recipientCompany,
          lengthTarget
        })
      });
    } catch (err) {
      return res.status(502).json({
        error: err.message || 'Failed to refine email with Ollama.'
      });
    }
  });

  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Cold Email Writer running at http://localhost:${PORT}`);
    console.log(`Configured Ollama endpoint: ${DEFAULT_OLLAMA_URL}`);
  });
}

module.exports = { createApp };
