const mongoose = require('mongoose');
const { ChatSession, ChatMessage } = require('../models');
const {
  getAiConfig,
  getAiStatus,
  generateAiChatResponse,
  retrieveCampusContext,
} = require('../services/aiService');

const activeGenerations = new Set();

/**
 * Safely migrates legacy embedded ChatSession.messages into ChatMessage collection once
 * using an atomic legacyMigrated flag to prevent duplicate migrations under concurrency.
 */
async function ensureLegacyMessagesMigrated(session) {
  if (!session || session.legacyMigrated || !Array.isArray(session.messages) || session.messages.length === 0) {
    return;
  }

  const claimed = await ChatSession.findOneAndUpdate(
    { _id: session._id, legacyMigrated: { $ne: true } },
    { $set: { legacyMigrated: true } },
    { new: true }
  );
  if (!claimed) return;

  const existingCount = await ChatMessage.countDocuments({ session: session._id });
  if (existingCount > 0) return;

  const docs = session.messages.map((m) => ({
    session: session._id,
    user: session.user,
    role: m.role,
    content: m.content || '',
    status: 'completed',
    sources: Array.isArray(m.sources) ? m.sources : [],
    createdAt: m.timestamp || session.createdAt || new Date(),
    updatedAt: m.timestamp || session.updatedAt || new Date(),
  }));

  if (docs.length > 0) {
    await ChatMessage.insertMany(docs);
  }
}

/**
 * Recovers interrupted 'pending' assistant messages left behind by a server restart or crash.
 */
async function recoverInterruptedGenerations(sessionId = null) {
  const { timeoutMs } = getAiConfig();
  const staleCutoff = new Date(Date.now() - (timeoutMs + 10000));
  const filter = {
    role: 'assistant',
    status: 'pending',
    ...(sessionId ? { session: sessionId, updatedAt: { $lt: staleCutoff } } : {}),
  };

  await ChatMessage.updateMany(filter, {
    $set: {
      status: 'failed',
      error: 'AI generation was interrupted before completion. Click Retry Generation to try again.',
    },
  });
}

function sanitizeGenerationError(err, provider = 'ollama') {
  if (!err) return 'AI generation failed. Please try again.';
  if (err.code === 'AI_QUOTA_EXCEEDED') {
    return 'The AI assistant has temporarily reached its free usage limit. Please try again later.';
  }
  if (err.code === 'AI_TIMEOUT' || err.code === 'OLLAMA_TIMEOUT') return err.message;
  if (err.code === 'MODEL_NOT_FOUND') {
    return provider === 'groq'
      ? 'Configured Groq AI model is currently unavailable.'
      : 'Configured Ollama model is not installed locally.';
  }
  if (err.code === 'AI_UNCONFIGURED' || err.code === 'AI_AUTH_ERROR' || err.code === 'AI_BUSY') {
    return err.message;
  }
  if (
    err.code === 'OLLAMA_MALFORMED_JSON' ||
    err.code === 'OLLAMA_EMPTY_RESPONSE' ||
    err.code === 'AI_MALFORMED_JSON' ||
    err.code === 'AI_EMPTY_RESPONSE'
  ) {
    return err.message;
  }
  if (err.code === 'OLLAMA_HTTP_ERROR' || err.code === 'AI_HTTP_ERROR' || err.code === 'AI_TRANSIENT_ERROR') {
    return provider === 'groq'
      ? 'Groq AI service encountered a temporary error. Please retry.'
      : 'Local Ollama server encountered an error while generating a response.';
  }
  return provider === 'groq'
    ? 'Could not reach the Groq AI service. Please try again shortly.'
    : 'Could not reach the local Ollama AI service. Ensure Ollama is running and retry.';
}

exports.recoverInterruptedGenerations = recoverInterruptedGenerations;

exports.getChatStatus = async (req, res) => {
  try {
    const health = await getAiStatus();
    return res.json(health);
  } catch {
    return res.status(500).json({ error: 'Failed to inspect AI service status.' });
  }
};

exports.listSessions = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;

    const [total, sessions] = await Promise.all([
      ChatSession.countDocuments({ user: req.user._id }),
      ChatSession.find({ user: req.user._id })
        .select('title createdAt updatedAt')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.json({
      sessions,
      pagination: { total, page, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch {
    return res.status(500).json({ error: 'Failed to retrieve chat sessions.' });
  }
};

exports.createSession = async (req, res) => {
  try {
    const { title } = req.body;
    const session = await ChatSession.create({
      user: req.user._id,
      title: (title || 'New Chat Session').trim().slice(0, 120),
    });

    return res.status(201).json({ session });
  } catch {
    return res.status(500).json({ error: 'Failed to create chat session.' });
  }
};

exports.getSession = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid chat session ID.' });
    }
    const session = await ChatSession.findOne({
      _id: req.params.id,
      user: req.user._id,
    });

    if (!session) {
      return res.status(404).json({ error: 'Chat session not found or access denied.' });
    }

    await ensureLegacyMessagesMigrated(session);
    await recoverInterruptedGenerations(session._id);

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 100));
    const skip = (page - 1) * limit;

    const [total, messages] = await Promise.all([
      ChatMessage.countDocuments({ session: session._id }),
      ChatMessage.find({ session: session._id })
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit),
    ]);

    return res.json({
      session: {
        _id: session._id,
        title: session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messages,
      },
      pagination: { total, page, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch {
    return res.status(500).json({ error: 'Failed to load chat session.' });
  }
};

exports.deleteSession = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid chat session ID.' });
    }

    let deletedSession = null;
    await mongoose.connection.transaction(async () => {
      deletedSession = await ChatSession.findOneAndDelete({
        _id: req.params.id,
        user: req.user._id,
      });
      if (deletedSession) {
        await ChatMessage.deleteMany({ session: deletedSession._id });
      }
    });

    if (!deletedSession) {
      return res.status(404).json({ error: 'Chat session not found.' });
    }

    return res.json({ message: 'Chat session deleted successfully.' });
  } catch {
    return res.status(500).json({ error: 'Failed to delete chat session.' });
  }
};

async function runGenerationForSession({ session, userQuery, assistantMsg }) {
  const config = getAiConfig();
  const msgKey = assistantMsg._id.toString();

  if (activeGenerations.has(msgKey)) {
    return {
      ok: false,
      httpStatus: 409,
      error: 'Generation is already in progress for this prompt.',
    };
  }

  activeGenerations.add(msgKey);
  try {
    if (config.provider === 'ollama') {
      const health = await getAiStatus();
      if (!health.online) {
        const errMsg = `Ollama local AI is offline. Start Ollama ('ollama serve') with model '${health.activeModel}' and retry.`;
        assistantMsg.status = 'failed';
        assistantMsg.error = errMsg;
        await assistantMsg.save();
        return { ok: false, httpStatus: 503, error: errMsg, isOllamaOffline: true, provider: 'ollama' };
      }

      if (!health.targetModelAvailable) {
        const errMsg = `Configured Ollama model '${health.activeModel}' is not installed locally. Run: ollama pull ${health.activeModel}`;
        assistantMsg.status = 'failed';
        assistantMsg.error = errMsg;
        await assistantMsg.save();
        return { ok: false, httpStatus: 503, error: errMsg, isModelMissing: true, provider: 'ollama' };
      }
    } else if (!config.groqApiKey) {
      const errMsg = 'Groq cloud AI is not configured on the server (missing GROQ_API_KEY).';
      assistantMsg.status = 'failed';
      assistantMsg.error = errMsg;
      await assistantMsg.save();
      return { ok: false, httpStatus: 503, error: errMsg, isProviderUnconfigured: true, provider: 'groq' };
    }

    const { contextText, sources } = await retrieveCampusContext(userQuery);

    // Build ordered conversation history strictly up to the paired user prompt
    const historyFilter = {
      session: session._id,
      status: 'completed',
      _id: { $ne: assistantMsg._id },
      createdAt: { $lte: assistantMsg.createdAt },
    };
    const recentCompleted = await ChatMessage.find(historyFilter)
      .sort({ createdAt: -1 })
      .limit(8);

    const history = recentCompleted.reverse().map((m) => ({
      role: m.role,
      content: m.content,
    }));

    try {
      const aiReply = await generateAiChatResponse(history, contextText);
      assistantMsg.content = aiReply;
      assistantMsg.status = 'completed';
      assistantMsg.error = '';
      assistantMsg.sources = sources;
      await assistantMsg.save();

      session.updatedAt = new Date();
      await session.save();

      return { ok: true, reply: aiReply, sources, provider: config.provider };
    } catch (aiErr) {
      const safeError = sanitizeGenerationError(aiErr, config.provider);
      assistantMsg.status = 'failed';
      assistantMsg.error = safeError;
      await assistantMsg.save();
      const httpStatus = aiErr.httpStatus || (aiErr.code === 'AI_TIMEOUT' ? 504 : 502);
      return {
        ok: false,
        httpStatus,
        error: safeError,
        isQuotaExceeded: aiErr.code === 'AI_QUOTA_EXCEEDED',
        isModelError: true,
        provider: config.provider,
      };
    }
  } finally {
    activeGenerations.delete(msgKey);
  }
}

exports.sendMessage = async (req, res) => {
  try {
    const { sessionId, message, clientRequestId } = req.body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message cannot be empty.' });
    }

    const trimmedMsg = message.trim();
    if (trimmedMsg.length > 4000) {
      return res.status(400).json({ error: 'Message cannot exceed 4000 characters.' });
    }

    const cleanReqId =
      typeof clientRequestId === 'string' && clientRequestId.trim()
        ? clientRequestId.trim().slice(0, 100)
        : undefined;

    let session = null;
    if (sessionId) {
      if (!mongoose.Types.ObjectId.isValid(sessionId)) {
        return res.status(400).json({ error: 'Invalid chat session ID.' });
      }
      session = await ChatSession.findOne({
        _id: sessionId,
        user: req.user._id,
      });
      if (!session) {
        return res.status(404).json({ error: 'Chat session not found or access denied.' });
      }
      await ensureLegacyMessagesMigrated(session);

      if (cleanReqId) {
        const existingUserMsg = await ChatMessage.findOne({
          session: session._id,
          clientRequestId: cleanReqId,
        });
        if (existingUserMsg) {
          const pairedAssistant =
            (await ChatMessage.findOne({ session: session._id, replyTo: existingUserMsg._id })) ||
            (await ChatMessage.findOne({
              session: session._id,
              role: 'assistant',
              createdAt: { $gte: existingUserMsg.createdAt },
            }).sort({ createdAt: 1 }));
          return res.json({
            reply: pairedAssistant?.content || '',
            sources: pairedAssistant?.sources || [],
            sessionId: session._id,
            sessionTitle: session.title,
            userMessage: existingUserMsg,
            assistantMessage: pairedAssistant,
            duplicate: true,
          });
        }
      }
    } else {
      session = await ChatSession.create({
        user: req.user._id,
        title: trimmedMsg.slice(0, 40) + (trimmedMsg.length > 40 ? '...' : ''),
      });
    }

    // 1. Persist user message immediately BEFORE generation
    const userMsgDoc = {
      session: session._id,
      user: req.user._id,
      role: 'user',
      content: trimmedMsg,
      status: 'completed',
    };
    if (cleanReqId) userMsgDoc.clientRequestId = cleanReqId;

    let userMessage;
    try {
      userMessage = await ChatMessage.create(userMsgDoc);
    } catch (err) {
      if (err.code === 11000 && cleanReqId) {
        const existingUserMsg = await ChatMessage.findOne({
          session: session._id,
          clientRequestId: cleanReqId,
        });
        const pairedAssistant = existingUserMsg
          ? await ChatMessage.findOne({ session: session._id, replyTo: existingUserMsg._id })
          : null;
        return res.json({
          reply: pairedAssistant?.content || '',
          sources: pairedAssistant?.sources || [],
          sessionId: session._id,
          sessionTitle: session.title,
          userMessage: existingUserMsg,
          assistantMessage: pairedAssistant,
          duplicate: true,
        });
      }
      throw err;
    }

    // 2. Create pending assistant message explicitly linked via replyTo
    const assistantMessage = await ChatMessage.create({
      session: session._id,
      user: req.user._id,
      role: 'assistant',
      replyTo: userMessage._id,
      content: '',
      status: 'pending',
    });

    // 3. Execute generation
    const outcome = await runGenerationForSession({
      session,
      userQuery: trimmedMsg,
      assistantMsg: assistantMessage,
    });

    if (!outcome.ok) {
      return res.status(outcome.httpStatus).json({
        error: outcome.error,
        provider: outcome.provider,
        isOllamaOffline: Boolean(outcome.isOllamaOffline),
        isModelMissing: Boolean(outcome.isModelMissing),
        isQuotaExceeded: Boolean(outcome.isQuotaExceeded),
        isModelError: Boolean(outcome.isModelError),
        sessionId: session._id,
        sessionTitle: session.title,
        userMessage,
        assistantMessage,
      });
    }

    return res.json({
      reply: outcome.reply,
      sources: outcome.sources,
      provider: outcome.provider,
      sessionId: session._id,
      sessionTitle: session.title,
      userMessage,
      assistantMessage,
    });
  } catch (err) {
    console.error('[ChatController.sendMessage] Error:', err);
    return res.status(500).json({ error: 'Failed to process chat message.' });
  }
};

exports.retryMessage = async (req, res) => {
  try {
    const { sessionId, messageId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(sessionId) || !mongoose.Types.ObjectId.isValid(messageId)) {
      return res.status(400).json({ error: 'Invalid session or message ID.' });
    }

    const session = await ChatSession.findOne({ _id: sessionId, user: req.user._id });
    if (!session) {
      return res.status(404).json({ error: 'Chat session not found or access denied.' });
    }

    // Atomically transition failed/stale assistant message to pending
    const assistantMessage = await ChatMessage.findOne({
      _id: messageId,
      session: session._id,
      user: req.user._id,
      role: 'assistant',
    });

    if (!assistantMessage) {
      return res.status(404).json({ error: 'Assistant message not found.' });
    }

    if (assistantMessage.status === 'completed') {
      return res.json({
        reply: assistantMessage.content,
        sources: assistantMessage.sources,
        sessionId: session._id,
        assistantMessage,
      });
    }

    if (activeGenerations.has(assistantMessage._id.toString())) {
      return res.status(409).json({ error: 'This prompt is already being generated.' });
    }

    // Find exact paired user prompt via replyTo first, falling back to preceding message
    let userMessage = null;
    if (assistantMessage.replyTo) {
      userMessage = await ChatMessage.findOne({
        _id: assistantMessage.replyTo,
        session: session._id,
        role: 'user',
      });
    }
    if (!userMessage) {
      userMessage = await ChatMessage.findOne({
        session: session._id,
        role: 'user',
        createdAt: { $lte: assistantMessage.createdAt },
      }).sort({ createdAt: -1 });
    }

    if (!userMessage) {
      return res.status(400).json({ error: 'Original user prompt not found for retry.' });
    }

    const lockedMsg = await ChatMessage.findOneAndUpdate(
      { _id: assistantMessage._id, status: { $in: ['failed', 'pending'] } },
      { $set: { status: 'pending', error: '' } },
      { new: true }
    );

    const outcome = await runGenerationForSession({
      session,
      userQuery: userMessage.content,
      assistantMsg: lockedMsg || assistantMessage,
    });

    if (!outcome.ok) {
      return res.status(outcome.httpStatus).json({
        error: outcome.error,
        provider: outcome.provider,
        isOllamaOffline: Boolean(outcome.isOllamaOffline),
        isModelMissing: Boolean(outcome.isModelMissing),
        isQuotaExceeded: Boolean(outcome.isQuotaExceeded),
        isModelError: Boolean(outcome.isModelError),
        sessionId: session._id,
        assistantMessage: lockedMsg || assistantMessage,
      });
    }

    return res.json({
      reply: outcome.reply,
      sources: outcome.sources,
      provider: outcome.provider,
      sessionId: session._id,
      assistantMessage: lockedMsg || assistantMessage,
    });
  } catch (err) {
    console.error('[ChatController.retryMessage] Error:', err);
    return res.status(500).json({ error: 'Failed to retry AI generation.' });
  }
};
