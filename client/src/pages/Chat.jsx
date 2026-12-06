import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Plus, Trash2, Send, AlertTriangle, Bot, User, RotateCcw } from 'lucide-react';
import api from '../api/client';

/**
 * Safely renders assistant text with fenced code blocks (```...```) and inline formatting
 * without dangerouslySetInnerHTML.
 */
function FormattedMessage({ content }) {
  if (!content) return null;
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div style={{ lineHeight: 1.6 }}>
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const inner = part.slice(3, -3);
          const firstNewline = inner.indexOf('\n');
          const lang = firstNewline !== -1 ? inner.slice(0, firstNewline).trim() : '';
          const code = firstNewline !== -1 ? inner.slice(firstNewline + 1) : inner;

          return (
            <div
              key={idx}
              style={{
                margin: '10px 0',
                borderRadius: '10px',
                border: '1px solid var(--border-color)',
                overflow: 'hidden',
                background: 'var(--bg-main)',
              }}
            >
              {lang && (
                <div
                  className="font-mono"
                  style={{
                    background: 'var(--bg-secondary)',
                    color: 'var(--accent-secondary)',
                    padding: '4px 12px',
                    fontSize: '0.72rem',
                    textTransform: 'uppercase',
                    borderBottom: '1px solid var(--border-color)',
                  }}
                >
                  {lang}
                </div>
              )}
              <pre
                className="font-mono"
                style={{
                  margin: 0,
                  padding: '12px',
                  overflowX: 'auto',
                  fontSize: '0.82rem',
                  color: 'var(--text-primary)',
                }}
              >
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        const inlineParts = part.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
        return (
          <span key={idx} style={{ whiteSpace: 'pre-wrap' }}>
            {inlineParts.map((chunk, cIdx) => {
              if (chunk.startsWith('`') && chunk.endsWith('`')) {
                return (
                  <code
                    key={cIdx}
                    className="font-mono"
                    style={{
                      background: 'var(--bg-main)',
                      border: '1px solid var(--border-color)',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      fontSize: '0.84em',
                      color: 'var(--accent-secondary)',
                    }}
                  >
                    {chunk.slice(1, -1)}
                  </code>
                );
              }
              if (chunk.startsWith('**') && chunk.endsWith('**')) {
                return <strong key={cIdx}>{chunk.slice(2, -2)}</strong>;
              }
              return chunk;
            })}
          </span>
        );
      })}
    </div>
  );
}

export default function Chat() {
  const [sessions, setSessions] = useState([]);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState({
    provider: 'groq',
    status: 'ready',
    online: true,
    targetModelAvailable: true,
    activeModel: '',
  });

  const messagesEndRef = useRef(null);
  const activeSessionRef = useRef(null);

  useEffect(() => {
    activeSessionRef.current = currentSessionId;
  }, [currentSessionId]);

  const fetchAiStatus = async () => {
    try {
      const { data } = await api.get('/chat/status');
      setAiStatus(data);
    } catch {
      setAiStatus((prev) => ({
        ...prev,
        status: 'offline',
        online: false,
        targetModelAvailable: false,
      }));
    }
  };

  const initWelcomeMessage = () => {
    setMessages([
      {
        _id: 'welcome',
        role: 'assistant',
        status: 'completed',
        content:
          'Hello! I am your Student Hub AI Campus Assistant. Ask me about engineering concepts, programming, study strategies, internship prep, or public campus discussions and marketplace listings.',
      },
    ]);
  };

  const loadSession = async (sessionId) => {
    setCurrentSessionId(sessionId);
    activeSessionRef.current = sessionId;
    try {
      const { data } = await api.get(`/chat/sessions/${sessionId}`);
      if (activeSessionRef.current !== sessionId) return;
      const loaded = data.session?.messages || [];
      if (loaded.length === 0) {
        initWelcomeMessage();
      } else {
        setMessages(loaded);
      }
    } catch {
      if (activeSessionRef.current === sessionId) initWelcomeMessage();
    }
  };

  const fetchSessions = async () => {
    try {
      const { data } = await api.get('/chat/sessions');
      const list = data.sessions || [];
      setSessions(list);
      if (!activeSessionRef.current && list.length > 0) {
        loadSession(list[0]._id);
      } else if (!activeSessionRef.current) {
        initWelcomeMessage();
      }
    } catch {
      initWelcomeMessage();
    }
  };

  const createNewChat = () => {
    setCurrentSessionId(null);
    activeSessionRef.current = null;
    initWelcomeMessage();
  };

  const deleteSession = async (e, sessionId) => {
    e.stopPropagation();
    try {
      await api.delete(`/chat/sessions/${sessionId}`);
      setSessions((prev) => prev.filter((s) => s._id !== sessionId));
      if (currentSessionId === sessionId) {
        createNewChat();
      }
    } catch {}
  };

  useEffect(() => {
    fetchAiStatus();
    fetchSessions();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const handleSend = async (e) => {
    e.preventDefault();
    const query = input.trim();
    if (!query || loading) return;

    const targetSessionId = currentSessionId;
    const clientRequestId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

    const tempUserId = `temp-user-${clientRequestId}`;
    setMessages((prev) => [
      ...prev.filter((m) => m._id !== 'welcome'),
      { _id: tempUserId, role: 'user', status: 'completed', content: query },
    ]);
    setInput('');
    setLoading(true);

    try {
      const { data } = await api.post(
        '/chat/message',
        {
          sessionId: targetSessionId,
          message: query,
          clientRequestId,
        },
        { timeout: 120000 }
      );

      if (!targetSessionId && data.sessionId) {
        if (activeSessionRef.current === null) {
          setCurrentSessionId(data.sessionId);
          activeSessionRef.current = data.sessionId;
        }
        fetchSessions();
      }

      if (activeSessionRef.current === (targetSessionId || data.sessionId)) {
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m._id !== tempUserId);
          return [
            ...withoutTemp,
            data.userMessage || { _id: tempUserId, role: 'user', status: 'completed', content: query },
            data.assistantMessage || {
              _id: `asst-${Date.now()}`,
              role: 'assistant',
              status: 'completed',
              content: data.reply,
              sources: data.sources,
            },
          ];
        });
      }
    } catch (err) {
      const errData = err.response?.data || {};
      const errMsg = errData.error || 'AI request failed. Please retry.';

      if (!targetSessionId && errData.sessionId) {
        if (activeSessionRef.current === null) {
          setCurrentSessionId(errData.sessionId);
          activeSessionRef.current = errData.sessionId;
        }
        fetchSessions();
      }

      if (activeSessionRef.current === (targetSessionId || errData.sessionId || null)) {
        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m._id !== tempUserId);
          return [
            ...withoutTemp,
            errData.userMessage || { _id: tempUserId, role: 'user', status: 'completed', content: query },
            errData.assistantMessage || {
              _id: `failed-${Date.now()}`,
              role: 'assistant',
              status: 'failed',
              content: '',
              error: errMsg,
            },
          ];
        });
      }
      fetchAiStatus();
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = async (failedMessageId) => {
    if (!currentSessionId || !failedMessageId || loading) return;
    const targetSessionId = currentSessionId;
    setLoading(true);

    try {
      const { data } = await api.post(
        `/chat/sessions/${targetSessionId}/messages/${failedMessageId}/retry`,
        {},
        { timeout: 120000 }
      );
      if (activeSessionRef.current === targetSessionId) {
        setMessages((prev) => prev.map((m) => (m._id === failedMessageId ? data.assistantMessage : m)));
      }
      fetchAiStatus();
    } catch (err) {
      const errData = err.response?.data || {};
      if (activeSessionRef.current === targetSessionId) {
        setMessages((prev) =>
          prev.map((m) =>
            m._id === failedMessageId
              ? errData.assistantMessage || { ...m, status: 'failed', error: errData.error || 'Retry failed.' }
              : m
          )
        );
      }
      fetchAiStatus();
    } finally {
      setLoading(false);
    }
  };

  const providerLabel = aiStatus.provider === 'groq' ? 'Groq Cloud' : 'Local Ollama';

  return (
    <div className="flex flex-col gap-md">
      <div className="page-header" style={{ marginBottom: '8px' }}>
        <div>
          <h1>Campus AI Assistant</h1>
          <p>
            Powered by {providerLabel} with safe public campus discussion and marketplace retrieval.
          </p>
        </div>
        <div className="flex items-center gap-sm">
          <span className={`badge ${aiStatus.online && aiStatus.targetModelAvailable ? 'badge-success' : 'badge-warning'}`}>
            <Sparkles size={13} />
            {aiStatus.online && aiStatus.targetModelAvailable
              ? `${providerLabel}: ${aiStatus.activeModel}`
              : !aiStatus.online
              ? `${providerLabel} Unavailable`
              : `Model Unavailable: ${aiStatus.activeModel}`}
          </span>
        </div>
      </div>

      {(!aiStatus.online || !aiStatus.targetModelAvailable) && (
        <div className="alert alert-warning" role="status">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
          <div>
            <strong>AI Service Notice:</strong>{' '}
            {aiStatus.provider === 'groq'
              ? aiStatus.error || 'Groq AI inference is currently unavailable. All other Student Hub features remain fully functional.'
              : !aiStatus.online
              ? `Local Ollama server is offline. Start it with "ollama serve" and ensure "${aiStatus.activeModel}" is installed. All other Student Hub features remain fully functional.`
              : `Ollama is online, but configured model "${aiStatus.activeModel}" is not installed. Run: ollama pull ${aiStatus.activeModel}`}
          </div>
        </div>
      )}

      <div className="split-pane">
        {/* Sessions Sidebar */}
        <div className="split-sidebar">
          <div style={{ padding: '12px', borderBottom: '1px solid var(--border-color)' }}>
            <button type="button" className="btn btn-primary w-full btn-sm" onClick={createNewChat}>
              <Plus size={15} />
              New Chat
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
            {sessions.length === 0 ? (
              <p className="text-muted text-center" style={{ fontSize: '0.82rem', marginTop: '18px' }}>
                No saved sessions yet.
              </p>
            ) : (
              sessions.map((s) => {
                const isSelected = currentSessionId === s._id;
                return (
                  <div
                    key={s._id}
                    onClick={() => loadSession(s._id)}
                    style={{
                      padding: '9px 12px',
                      borderRadius: '8px',
                      border: isSelected ? '1px solid var(--accent-soft-border)' : '1px solid transparent',
                      background: isSelected ? 'var(--accent-soft)' : 'transparent',
                      marginBottom: '4px',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '0.84rem',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                      {s.title || 'Chat Session'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Delete chat session"
                      onClick={(e) => deleteSession(e, s._id)}
                      style={{ padding: '2px 4px', color: 'var(--text-secondary)' }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Chat Main */}
        <div className="split-main">
          <div className="chat-messages">
            {messages.map((m, idx) => {
              const isUser = m.role === 'user';
              const isFailed = m.status === 'failed';
              return (
                <div
                  key={m._id || idx}
                  style={{
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: '82%',
                  }}
                >
                  <div
                    className={`chat-bubble ${isUser ? 'user' : 'other'}`}
                    style={isFailed ? { borderColor: 'var(--danger-border)', background: 'var(--danger-bg)' } : undefined}
                  >
                    <div
                      className="flex items-center gap-xs font-mono"
                      style={{
                        fontSize: '0.7rem',
                        opacity: 0.78,
                        marginBottom: '6px',
                        textTransform: 'uppercase',
                      }}
                    >
                      {isUser ? <User size={12} /> : <Bot size={12} />}
                      <span>{isUser ? 'You' : `Assistant${aiStatus.activeModel ? ` (${aiStatus.activeModel})` : ''}`}</span>
                    </div>

                    {isFailed ? (
                      <div className="flex flex-col gap-sm">
                        <p style={{ color: 'var(--danger-text)', fontSize: '0.88rem' }}>
                          {m.error || 'Generation failed.'}
                        </p>
                        {currentSessionId && m._id && !String(m._id).startsWith('failed-') && (
                          <div>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={loading}
                              onClick={() => handleRetry(m._id)}
                            >
                              <RotateCcw size={13} />
                              Retry Generation
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <FormattedMessage content={m.content} />
                    )}

                    {m.sources && m.sources.length > 0 && (
                      <div
                        style={{
                          marginTop: '10px',
                          paddingTop: '8px',
                          borderTop: '1px solid var(--border-color)',
                          fontSize: '0.8rem',
                        }}
                      >
                        <strong style={{ color: 'var(--accent-secondary)' }}>Campus References:</strong>
                        <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                          {m.sources.map((src, sIdx) => (
                            <li key={sIdx}>
                              <span className="text-muted">{src.type}: </span>
                              <Link to={src.url || '/app/home'} style={{ color: 'var(--accent-secondary)', textDecoration: 'underline' }}>
                                {src.title}
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="chat-bubble other" style={{ maxWidth: '75%' }}>
                <div className="flex items-center gap-sm text-muted" style={{ fontSize: '0.86rem' }}>
                  <div className="spinner" style={{ width: '16px', height: '16px' }} />
                  <span>Generating response via {providerLabel}…</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form onSubmit={handleSend} className="chat-input-bar">
            <input
              type="text"
              className="input"
              aria-label="Ask AI Assistant"
              maxLength={4000}
              placeholder="Ask about coding, study strategies, internships, or campus listings..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
            />
            <button type="submit" className="btn btn-primary" disabled={loading || !input.trim()}>
              <Send size={15} />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
